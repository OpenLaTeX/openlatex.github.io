import { Button, Modal, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';

interface Props {
  code: string | null;
  opened: boolean;
  onClose: () => void;
}

export const CollabNoticeModal = ({ code, opened, onClose }: Props) => {
  const { t } = useTranslation();

  if (!code) return null;

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('collabGuestNoticeTitle')}
      centered
      size="sm"
    >
      <Stack gap="md">
        <Text size="sm">
          {t('collabGuestNoticeText', { code })}
        </Text>
        <Button onClick={onClose} fullWidth>
          {t('startWriting')}
        </Button>
      </Stack>
    </Modal>
  );
};
