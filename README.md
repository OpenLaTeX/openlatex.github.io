![OpenLaTeX Logo](docs/assets/logo.png)

# [openlatex.github.io : Collaborative web LaTeX editor](https://openlatex.github.io)

## Development info

**Made by**: Baptiste Lavogiez  
**Links**:  
- Email: [baptiste.lavogiez@proton.me](mailto:baptiste.lavogiez@proton.me)  
- GitHub: [blavogiez](https://github.com/blavogiez) | [OpenLaTeX (GitHub Pages hosting)](https://github.com/OpenLaTeX)
- Hosted on [my Proxmox infra](https://github.com/blavogiez-org/proxmox-configuration) on Kubernetes, auto-deployed and accessible at [openlatex.blavogiez.fr](https://openlatex.blavogiez.fr)

## Table of contents

- [Overview and goals](#overview-and-goals)
- [Quick install](#quick-install)
  - [1. Basic deployment (1-line standalone Compose)](#1-basic-deployment-1-line-standalone-compose)
  - [2. Advanced deployment (Kubernetes cluster & Helm)](#2-advanced-deployment-kubernetes-cluster--helm)
- [Kubernetes architecture in practice](#kubernetes-architecture-in-practice)
- [Kubernetes cluster and autoscaling](#kubernetes-cluster-and-autoscaling)
- [Real-time collaboration](#real-time-collaboration)
- [Security & network](#security--network)


## Overview and goals

This project deploys an open-source collaborative LaTeX server accessible from the web, with a built-in database to manage projects and collaborate in real time on the same document using Yjs.

On the technical side, the stack automates deployments (GitHub Actions CI/CD, Helm, ArgoCD), observes application metrics ([Grafana dashboards per namespace](https://openlatex.blavogiez.fr/grafana/dashboards)) and hardens the infrastructure (GPG encryption, automated S3 backups, NetworkPolicies hardening, isolated compilation and rate limiting).

The goal is to build hands-on skills on concrete cases: **Git / CI/CD** (auto-deployment, selective matrix builds), **Infrastructure as Code** (Terraform for Proxmox, cloud-init for K3S), and especially **Kubernetes / Helm** (decoupled scalable architecture design, HPA, automated per-namespace deployment by branch, NetworkPolicies hardening) and **observability** (Prometheus & Grafana).

***I should mention that using Kubernetes is probably over-engineered for this project, and that's intentional because I wanted to use this project to practice deploying typical applications (CRUD, job queues, backups, Gateway API, hardening...) on Kubernetes. The Compose install is enough for most cases.***

## Quick install

### 1. Basic deployment (1-line standalone Compose)

A quick `curl | sh` (after reading the script first, of course!) installs a non-Kubernetes version bundling all components in Docker Compose (frontend, API, standalone compiler, PostgreSQL, monitoring) ([`docker-compose.full-standalone.yml`](deploy/compose/docker-compose.full-standalone.yml)). For basic usage it works fine. Even though I ultimately always deploy on the Kubernetes version, I use this Compose setup to test changes locally with its [Makefile](Makefile).

```bash
curl -fsSL https://raw.githubusercontent.com/OpenLaTeX/openlatex.github.io/refs/heads/main/deploy/curl/install-compose-standalone.sh | sh
```

I put up a demo instance running on [openlatex-compose-only.blavogiez.fr](https://openlatex-compose-only.blavogiez.fr) (and it also has its [associated Grafana dashboards](https://openlatex-compose-only.blavogiez.fr/grafana/dashboards)).

---

### 2. Advanced deployment (Kubernetes cluster & Helm)

I deploy everything on Kubernetes (the main site runs entirely on it) making heavy use of Helm templating ([`deploy/kubernetes/charts/openlatex/`](deploy/kubernetes/charts/openlatex/)).
For this I have 3 VMs running on [my Proxmox](https://github.com/blavogiez-org/proxmox-configuration) described with [Terraform (BPG Provider)](infra/terraform/). The cluster is bootstrapped via cloud-init.
> <details>
> once I've done a bit more standard Kubernetes cluster administration, I might switch to Talos Linux
> </details>

Deployments are fully automated via the Helm chart (published to GHCR) and ArgoCD, separated by environment: pushes to `main` deploy the `openlatex-prod` namespace ([openlatex.blavogiez.fr](https://openlatex.blavogiez.fr)) and other branches deploy `openlatex-dev`.

## Kubernetes architecture in practice

The architecture is fully containerized (images built + pushed on change by [CI/CD](#cicd)) and deployed as microservices on the K3S Kubernetes cluster:

| Service | Port | Role | Deployment |
|---|---|---|---|
| Frontend | 80 | Web interface served by Caddy | K3S Pod (or GitHub Pages) |
| Account Manager | 8000 | JWT auth, projects/files CRUD | K3S Pod (`account-crud-api`) |
| Collaboration | 7000 | Yjs WebSocket for real-time editing | K3S Pod (`collab-websocket`) |
| Queue Producer | 9000 | Receives HTTP compile requests and pushes to BullMQ queue | K3S Pod (`queue-producer`) |
| Queue Worker | - | `pdflatex` workers consuming the BullMQ queue | K3S Pods scaled by HPA (`queue-worker`) |
| PostgreSQL DB | 5432 | Stores accounts, projects and files | K3S Pod (Bitnami PostgreSQL subchart) |
| Redis (queue broker) | 6379 | Compilation queue for BullMQ | K3S Pod (`redis`) |
| Backups | - | GPG-encrypted PostgreSQL dumps to S3-compatible endpoint | K3S Pod (`pg-bkup-s3`) |
| Monitoring | 9090 / 3000 | Prometheus StatefulSet & Grafana | `monitoring` namespace |

```mermaid
flowchart TD
    subgraph Internet["Internet & external access (openlatex.blavogiez.fr)"]
      U[User browser] -->|HTTPS openlatex.blavogiez.fr| Tunnel[Cloudflare Tunnel]
      U -->|HTTPS openlatex.github.io| FEPages[Frontend GitHub Pages]
    end

    subgraph K3S[K3S cluster - 1 control plane + 2 workers]
      Gateway[Gateway API Traefik - kube-system namespace]

      subgraph AppNS["openlatex-prod / dev namespace auto-deployed per Git branch (main / other)"]
        subgraph WebServices[Web services & data]
          FE[Frontend Caddy]
          AM[Account CRUD API - 8000]
          Collab[Collab WebSocket - 7000]
          PG[(PostgreSQL Bitnami)]
          Bkup[pg-bkup-s3]
          
          AM --> PG
          Collab --> PG
          Bkup -->|pg_dump GPG| PG
        end

        subgraph CompilePipeline[Compilation pipeline]
          Producer[Queue Producer - 9000]
          Redis[(Redis)]
          Comp[LaTeX queue consumers]
          HPA{HPA 8-20 / 2-8}

          Producer --> Redis --> Comp
          HPA -.->|Scale| Comp
        end
      end

      subgraph MonitoringNS[monitoring namespace]
        Graf[Grafana] --> Prom[Prometheus StatefulSet]
        KSM[kube-state-metrics]
      end
    end

    subgraph Storage[S3 storage]
      B2[(Backblaze B2)]
    end

    %% External connection to K3S
    Tunnel --> Gateway

    %% Gateway API routing
    Gateway -->|/| FE
    Gateway -->|/auth, /projects| AM
    Gateway -->|/socket| Collab
    Gateway -->|/compile| Producer
    Gateway -->|/grafana| Graf

    %% Backups
    Bkup -->|Upload S3| B2

    %% Metrics
    Prom -.->|Scrape| AM
    Prom -.->|Scrape| Producer
    Prom -.->|Scrape| KSM
```

The infrastructure is isolated from the public network: web access goes through a **Cloudflare Tunnel** talking to the **Kubernetes Gateway API** (Traefik `Gateway` & `HTTPRoute`) on the K3S cluster. Internal traffic is restricted to the strict minimum with a default deny NetworkPolicy and targeted allow rules. Remote administration goes through the WireGuard VPN I set up on Proxmox.

## Kubernetes cluster and autoscaling

The `openlatex` Helm chart factors out all deployments through a common template contract in `values.yaml`. I kept it as simple as possible by writing the minimal contract needed for the app.

Short excerpt:
![contract call by 3 services](docs/assets/image.png)

A few settings differ per environment (`values-prod.yaml` and `values-dev.yaml`):

- **production** (`openlatex-prod`): [openlatex.blavogiez.fr](https://openlatex.blavogiez.fr), **8 to 20 workers**
- **development** (`openlatex-dev`): **2 to 8 workers**, S3 backup disabled


- **Autoscaling (HPA)**: targets **50% CPU utilization**
  - `scaleUp`: `stabilizationWindowSeconds: 120`, up to +3 pods / 60s
  - `scaleDown`: `stabilizationWindowSeconds: 600`, up to -2 pods / 240s

  Autoscaling is a bit forced here (in practice giving larger limits to the compiler would perform almost the same), I mainly added it to learn how to work with one, see a few subtleties, and design a scalable architecture (decoupled queue handling with a producer, consumer and broker).

- The control plane is `tainted`

## Real-time collaboration

The `collab-websocket` service (port **7000**, [`backend/collab-websocket/`](backend/collab-websocket/)) is a Node.js WebSocket server based on **Yjs** + **y-websocket**. The JWT token and project access permissions are checked during the WebSocket handshake. When a project is opened, the Yjs document is initialized from the files stored in PostgreSQL and syncs client-side with CodeMirror 6.

## Security & network

- **Kubernetes NetworkPolicies** ([`default-networking.yaml`](deploy/kubernetes/charts/openlatex/templates/default-networking.yaml), [`networking.yaml`](deploy/kubernetes/charts/openlatex/templates/networking.yaml)):
  - *Default Deny* policy (all ingress/egress blocked, except Traefik ingress from `kube-system` and CoreDNS egress)
  - PostgreSQL ingress restricted to authorized pods only (`account-crud-api`, `collab-websocket`, `pg-bkup`).
  - Prometheus ingress restricted to scraping endpoints (`queue-producer`, `account-crud-api`).
- **Security contexts**: containers run as a standardized non-root user (`UID 10000`).
<details>
to go further I will look into using a more isolated container runtime like Kata
</details>


- **Temporary compilation** ([`backend/compiler/queue-worker/lib/Compiler.js`](backend/compiler/queue-worker/lib/Compiler.js)):
  - `pdflatex -interaction=nonstopmode -no-shell-escape`
  - Hard timeout at **30 s**, `maxBuffer` 10 MiB, executed in a temporary directory deleted after compilation.
- **Auth & rate limiting**: passwords hashed with `bcrypt` (10 rounds), JWT sessions. Rate limiting is enforced by `express-rate-limit` (10 compilations/min, 15 auth/5 min, 30 API requests/min).

## Backups

PostgreSQL database backups are automated in both versions using [pg-bkup](https://github.com/jkaninda/pg-bkup).
It's a straight-to-the-point tool, just a container with its environment variables (including its cron expression), which I picked to keep things simple.

## Monitoring

The monitoring stack is deployed in the dedicated `monitoring` namespace via its own Helm chart:

- **Prometheus** deployed as a **StatefulSet** with persistent storage to keep metrics history.
- **kube-state-metrics** for visibility into K3S resources and replicas.
- **Grafana** publicly exposed in read-only mode at [openlatex.blavogiez.fr/grafana/dashboards](https://openlatex.blavogiez.fr/grafana/dashboards) with dashboards parameterized by namespace (`openlatex-prod` / `openlatex-dev`):
  - **Account Manager CRUD API**: HTTP response times (p50/p95), throughput, memory, event loop lag.
  - **Compiler & K3S**: compilation time, Redis queue depth, actual replicas vs HPA min/max, pod CPU / RAM.
  - **PostgreSQL & Backups**: connections, DB size, user backup success rate.

<img width="1852" height="962" alt="Grafana dashboards" src="https://github.com/user-attachments/assets/44c80388-68c3-46cc-8172-0a332a76f048" />

To keep metrics populated and monitor the app and its behavior under load, randomized k6 load tests run continuously via cronjob.

## Tests

- **Backend Jest unit tests** (`backend/tests/`): auth, permissions, stateless compilation (run in the `code-test` CI job).
- **Grafana k6 load tests** ([`infra/load-tests/k6/`](infra/load-tests/k6/)): multi-persona scenarios. The `infra-load-tests` CI job triggers the `Grouped` profile (~250 compilations in 1m30) after each deployment to verify load handling and HPA responsiveness.
- A secret header `X-Test-Key` (`TEST_BYPASS_SECRET`) lets k6 bypass rate limiting during tests.

## CI/CD

The GitHub Actions workflow [`.github/workflows/main-build-deploy.yml`](.github/workflows/main-build-deploy.yml) automates the whole pipeline:

1. **`code-test`**: basic test validation
2. **`services-to-build`**: detects modified services in the latest commit via [`action-changed-files`, a reusable public action](https://github.com/hellofresh/action-changed-files/tree/master) that goes further than others with regex lookahead extraction
<details>
the action takes all files changed since the last commits and matches their paths against these patterns
          
when it matches, it extracts ?P<service> as a changed service and adds it to the matrix json.
</details>

3. **`build-push-changed-container-images`**: previously detected modified services are built and pushed to GHCR, using GHA matrix / parallelism to factor out the workflow (between 0 and 5 jobs)
4. **`publish-helm-chart` & deployment**: publishes the Helm chart to GHCR (OCI registry) and deploys to the K3S cluster **in the target namespace based on the branch (`openlatex-prod` for `main`, `openlatex-dev` for others)**
5. **`infra-load-tests`**: runs the k6 load scenario against the deployed infrastructure (250 tests to see how it reacts / holds up and whether speeds are good).

In the pipeline I paid attention to:
- externalizing code (avoiding more than 5 lines of inline shell)
- reusing what already exists (the big advantage of GHA), like the changed-files action
- eliminating redundancy (= using matrix / parallelism)
- keeping it fast (by filtering what actually needs to run, like only building images whose files changed since the last commit. The fastest CI/CD job is the one you don't have to run because it's unnecessary)

In short, a DAG is easier to read as an image!

![CI/CD DAG](docs/assets/image-1.png)

## Rate limits / DB quotas

- 10 compilations / min per IP
- 30 HTTP requests / min per IP on API endpoints
- 15 auth attempts / 5 min per IP
- 5 projects max per account and 10 MiB max per project (enforced by PostgreSQL triggers `trg_project_count` and `trg_project_size`)

## Procedures & maintenance

A few procedures I wrote:

- [Database backup](docs/procedures/sauvegarde-bdd.md)
- [Database restore](docs/procedures/restaurer-bdd.md)
- [Cloud transition / VPS migration](docs/procedures/transition-cloud.md)

## Personal note

I write all my school reports in LaTeX (in an academic context, I find the output much cleaner than anything else and above all it's versionable since it's docs as code). [Example report](https://github.com/blavogiez/modulab-java-semester-3/blob/master/rendus/analyse/rapport/G2_SAE3.3-Rapport_Analyse.pdf)

I needed a tool accessible anywhere with a database to work on course reports and write in groups easily. Beyond the tool itself, it mostly became my hands-on playground to level up on a DevOps stack.

In the end I estimate I got:
- 10% strict utility from the project
- 90% from what I learned building / deploying it. I've been working on it for 10 months, a bit every week, and it lets me evolve with it: if I want to learn a new piece of a stack or push it further, I just apply it to this project.

I still have a lot to learn and will keep working on this project and my Proxmox administration.

## Tech stack

| Domain | Tools |
|---|---|
| **Infrastructure, Kubernetes** | Terraform (Proxmox), K3S (1 control plane + 2 workers), Helm, HPA, Kubernetes Gateway API (Traefik), ArgoCD |
| **Automation, CI/CD** | GitHub Actions (selective matrix builds), GHCR |
| **Containerization** | Docker, Docker Compose (standalone version), CI/CD image builds |
| **Observability** | Prometheus (StatefulSet), Grafana, exporters such as kube-state-metrics |
| **Security, Backups** | Cloudflare Tunnel, NetworkPolicies hardening (Default Deny mode), S3 backup deployment, GPG, Backblaze B2 |
| **Application** | Node.js 22, Express, BullMQ, Redis, JWT, `bcrypt`, `pg`, `prom-client`, Yjs, y-websocket |
| **Database** | PostgreSQL (Bitnami subchart, quota triggers, BYTEA) |
| **Testing** | Jest (backend unit tests), Grafana k6 (automated load testing) |

## License

This project is open-source and available under the Apache license.
