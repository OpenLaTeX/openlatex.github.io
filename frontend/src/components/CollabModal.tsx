import { Button, CopyButton, Divider, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  opened: boolean;
  onClose: () => void;
  collabRoom: string | null;
  onStartCollab: (code?: string) => void;
  onLeaveCollab: () => void;
}

export const CollabModal = ({
  opened,
  onClose,
  collabRoom,
  onStartCollab,
  onLeaveCollab
}: Props) => {
  const { t } = useTranslation();
  const [joinCode, setJoinCode] = useState('');

  const activeCode = collabRoom;
  const shareUrl = activeCode
    ? `${window.location.origin}/collab/code/${activeCode}`
    : '';

  const handleStart = () => {
    const randomCode = 'latex-' + Math.random().toString(36).substring(2, 8);
    onStartCollab(randomCode);
  };

  const handleJoin = () => {
    const trimmed = joinCode.trim();
    if (!trimmed) return;
    onStartCollab(trimmed);
    setJoinCode('');
    onClose();
  };

  return (
    <Modal opened={opened} onClose={onClose} title={t('collabModalTitle')} size="sm">
      <Stack gap="md">
        {activeCode ? (
          <>
            <Text size="sm">{t('collabShareDesc')}</Text>
            <TextInput
              label={t('collabCode')}
              value={activeCode}
              readOnly
            />
            <TextInput
              label={t('collabLink')}
              value={shareUrl}
              readOnly
            />
            <CopyButton value={shareUrl} timeout={2000}>
              {({ copied, copy }) => (
                <Button variant={copied ? 'default' : 'filled'} onClick={copy} fullWidth>
                  {copied ? t('linkCopied') : t('copyLink')}
                </Button>
              )}
            </CopyButton>
            <Button variant="subtle" color="red" onClick={onLeaveCollab} fullWidth>
              {t('leaveCollab')}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={handleStart} fullWidth>
              {t('shareCollab')}
            </Button>
            <Divider label={t('or')} labelPosition="center" />
            <Group align="flex-end" gap="xs">
              <TextInput
                style={{ flex: 1 }}
                placeholder={t('joinCollabPlaceholder')}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
              />
              <Button variant="default" onClick={handleJoin} disabled={!joinCode.trim()}>
                {t('join')}
              </Button>
            </Group>
          </>
        )}
      </Stack>
    </Modal>
  );
};
