import { Center, Loader, useMantineColorScheme } from '@mantine/core';
import { useHotkeys } from 'react-hotkeys-hook';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthView } from './components/AuthView';
import { CollaboratorsModal } from './components/CollaboratorsModal';
import { CollabModal } from './components/CollabModal';
import { CollabNoticeModal } from './components/CollabNoticeModal';
import { ProjectsView } from './components/ProjectsView';
import { SettingsModal } from './components/SettingsModal';
import { TemplatesModal } from './components/TemplatesModal';
import { Workspace } from './components/Workspace';
import type { Template } from './domain/templates';
import { useAuth } from './hooks/useAuth';
import { useWorkspace } from './hooks/useWorkspace';
import { confirmDialog } from './lib/dialogs';
import { storage } from './lib/storage';
import type { EditorHandle } from './types';

type View = 'workspace' | 'auth' | 'projects';

export default function App() {
  const { t } = useTranslation();
  const auth = useAuth();
  const editorRef = useRef<EditorHandle>(null);
  const [view, setView] = useState<View>('workspace');
  const [settings, setSettings] = useState(false);
  const [collaborators, setCollaborators] = useState(false);
  const [templates, setTemplates] = useState(false);
  const [collabModal, setCollabModal] = useState(false);
  const [collabNotice, setCollabNotice] = useState<string | null>(null);
  const [autoSave, setAutoSaveState] = useState(storage.autoSave);
  const [interval, setIntervalState] = useState(storage.autoSaveInterval);
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const workspace = useWorkspace({
    authenticated: Boolean(auth.session),
    autoSave,
    autoSaveInterval: interval,
    editorRef,
    openAuth: () => setView('auth')
  });
  const { startCollab } = workspace;

  useEffect(() => {
    const pathMatch = window.location.pathname.match(/^\/collab\/(?:code\/)?([^/?]+)/);
    const searchCode = new URLSearchParams(window.location.search).get('collab');
    const hashMatch = window.location.hash.match(/^#\/collab\/(?:code\/)?([^/?]+)/);
    const code = pathMatch ? pathMatch[1] : (searchCode || (hashMatch ? hashMatch[1] : null));

    if (code) {
      startCollab(code);
      setCollabNotice(code);
      if (pathMatch) {
        window.history.replaceState({}, '', '/');
      }
    }
  }, [startCollab]);

  useHotkeys('mod+enter', () => void workspace.compile(), {
    preventDefault: true,
    enableOnFormTags: false
  });

  const selectTemplate = async (template: Template) => {
    const success = await workspace.reset(false, {
      name: template.id === 'blank' ? t('newProject') : template.defaultProjectName,
      content: template.content
    });
    if (success) {
      setTemplates(false);
      setView('workspace');
    }
  };

  if (auth.checking) {
    return <Center h="100dvh"><Loader size="sm" /></Center>;
  }

  if (view === 'auth') {
    return <AuthView auth={auth} onBack={() => setView('workspace')} />;
  }

  if (view === 'projects') {
    return (
      <>
        <ProjectsView
          onBack={() => setView('workspace')}
          onOpen={async (id) => {
            const loaded = await workspace.load(id);
            if (loaded) setView('workspace');
            return loaded;
          }}
          onNew={async () => {
            setTemplates(true);
          }}
        />
        <TemplatesModal
          opened={templates}
          onClose={() => setTemplates(false)}
          onSelect={(template) => void selectTemplate(template)}
        />
      </>
    );
  }

  const logout = async () => {
    if (
      workspace.project.dirty &&
      !(await confirmDialog(t('logoutConfirmTitle'), t('logoutConfirmMsg')))
    ) return;
    await auth.logout();
    await workspace.reset(true);
  };

  return (
    <>
      <Workspace
        workspace={workspace}
        editorRef={editorRef}
        email={auth.session?.email ?? null}
        dark={colorScheme === 'dark'}
        onAuth={() => setView('auth')}
        onLogout={() => void logout()}
        onProjects={() => setView('projects')}
        onSettings={() => setSettings(true)}
        onCollaborators={() => setCollaborators(true)}
        onTemplates={() => setTemplates(true)}
        onCollabModal={() => setCollabModal(true)}
      />
      <SettingsModal
        opened={settings}
        onClose={() => setSettings(false)}
        theme={colorScheme === 'dark' ? 'dark' : 'light'}
        onTheme={(theme) => {
          storage.setTheme(theme);
          setColorScheme(theme);
        }}
        autoSave={autoSave}
        onAutoSave={(enabled) => {
          storage.setAutoSave(enabled);
          setAutoSaveState(enabled);
        }}
        interval={interval}
        onInterval={(minutes) => {
          storage.setAutoSaveInterval(minutes);
          setIntervalState(minutes);
        }}
      />
      <CollaboratorsModal
        projectId={workspace.projectId}
        opened={collaborators}
        onClose={() => setCollaborators(false)}
      />
      <TemplatesModal
        opened={templates}
        onClose={() => setTemplates(false)}
        onSelect={(template) => void selectTemplate(template)}
      />
      <CollabModal
        opened={collabModal}
        onClose={() => setCollabModal(false)}
        collabRoom={workspace.collabRoom}
        onStartCollab={workspace.startCollab}
        onLeaveCollab={workspace.leaveCollab}
      />
      <CollabNoticeModal
        code={collabNotice}
        opened={Boolean(collabNotice)}
        onClose={() => setCollabNotice(null)}
      />
    </>
  );
}
