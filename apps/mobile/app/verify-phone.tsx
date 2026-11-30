import { router } from 'expo-router';
import { PhoneVerify } from '@/components/phone-verify';
import { Screen, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';

/** Right after signing up: confirm the phone (can be done later, before posting a request or offering services). */
export default function VerifyPhone() {
  const { t } = useT();
  const done = () => router.replace('/');
  return (
    <Screen>
      <PhoneVerify onDone={done} />
      <Text variant="small" style={{ textAlign: 'center' }}>
        <Text variant="small" style={{ textDecorationLine: 'underline' }} onPress={done}>{t('Later')}</Text> · {t('You can look around now and confirm before posting a request or offering services.')}
      </Text>
    </Screen>
  );
}
