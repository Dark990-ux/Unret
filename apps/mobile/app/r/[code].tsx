import { Redirect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/lib/auth';

/** unret.ro/r/CODE opened in the app: sign-up with the invitation code filled in (or home if already signed in). */
export default function Invitation() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { me } = useAuth();
  if (me) return <Redirect href="/" />;
  return <Redirect href={{ pathname: '/(auth)/register', params: { ref: code } }} />;
}
