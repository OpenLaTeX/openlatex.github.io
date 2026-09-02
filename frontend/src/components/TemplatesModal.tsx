import { Button, Modal, Stack } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { TEMPLATES, type Template } from '../domain/templates';

interface Props {
  opened: boolean;
  onClose: () => void;
  onSelect: (template: Template) => void;
}

export const TemplatesModal = ({ opened, onClose, onSelect }: Props) => {
  const { t } = useTranslation();

  return (
    <Modal opened={opened} onClose={onClose} title={t('templates')} size="sm">
      <Stack gap="xs">
        {TEMPLATES.map((template) => (
          <Button
            key={template.id}
            variant="default"
            justify="flex-start"
            fullWidth
            onClick={() => onSelect(template)}
          >
            {t(template.nameKey)}
          </Button>
        ))}
      </Stack>
    </Modal>
  );
};
