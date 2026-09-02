import blankTemplate from '../templates/blank.tex?raw';
import cvTemplate from '../templates/cv.tex?raw';
import labReportTemplate from '../templates/lab-report.tex?raw';
import scientificPaperTemplate from '../templates/scientific-paper.tex?raw';

export interface Template {
  id: 'lab-report' | 'scientific-paper' | 'cv' | 'blank';
  nameKey: string;
  defaultProjectName: string;
  content: string;
}

export const TEMPLATES: Template[] = [
  {
    id: 'lab-report',
    nameKey: 'templateLabReportTitle',
    defaultProjectName: 'Rapport de TP',
    content: labReportTemplate
  },
  {
    id: 'scientific-paper',
    nameKey: 'templateArticleTitle',
    defaultProjectName: 'Article scientifique',
    content: scientificPaperTemplate
  },
  {
    id: 'cv',
    nameKey: 'templateCvTitle',
    defaultProjectName: 'CV LaTeX',
    content: cvTemplate
  },
  {
    id: 'blank',
    nameKey: 'templateBlankTitle',
    defaultProjectName: 'Nouveau projet',
    content: blankTemplate
  }
];

export const DEFAULT_TEMPLATE = TEMPLATES[0];
