import React, { useContext, useEffect } from 'react';
import { NavigationContainerRefContext } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import WelcomeScreen from '../screens/auth/WelcomeScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import CreateAccountScreen from '../screens/auth/CreateAccountScreen';
import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen';
import ResetPasswordScreen from '../screens/auth/ResetPasswordScreen';
import SecondStepScreen from '../screens/auth/SecondStepScreen';
import { secondStepOpensWith } from '../services/secondStep/ask';
import RoleSelectionScreen from '../screens/auth/RoleSelectionScreen';
import type { SignupRoleNoticeKind } from '../lib/signupRoleNotice';
import AcceptInviteScreen from '../screens/auth/AcceptInviteScreen';
import AuthCallbackScreen from '../screens/auth/AuthCallbackScreen';
import EmailVerifiedScreen from '../screens/auth/EmailVerifiedScreen';
import SupportInboxScreen from '../screens/support/SupportInboxScreen';
import { SignedOutPublicSpacePreview } from '../screens/community/PublicSpacePreviewScreen';
import PublicSpaceJoinSheet from '../components/community/public/PublicSpaceJoinSheet';
import { Colors } from '../constants/colors';

export type AuthStackParamList = {
  Welcome: undefined;
  Login: { email?: string } | undefined;
  // CreateAccount accepts an invite_code param when arriving from a deep link
  // (`tgp://join/<code>` or `https://app.trygrowthproject.com/join/<code>`).
  // Email Pipeline v1 also passes `email` when bouncing from
  // AcceptInviteScreen so the signup form is prefilled.
  CreateAccount: { invite_code?: string; email?: string } | undefined;
  ForgotPassword: undefined;
  // Audit fix CR-1: ResetPassword consumes the access_token + refresh_token
  // pair Supabase puts in the recovery email URL fragment. Both must be
  // present for the form to submit; missing tokens render an expired-link
  // empty state. See screens/auth/ResetPasswordScreen.tsx.
  ResetPassword: { access_token?: string; refresh_token?: string } | undefined;
  // TWO-STEP-M: the six digits of a coach with two-step sign-in. No params: the sign-in it belongs to waits in
  // services/secondStep/ask, and its tokens never stand in the navigation state.
  SecondStep: undefined;
  // `inviteAttachError` is set when signup succeeded but the backend said
  // `invite_attached:false`; RoleSelection then shows the enter-code retry
  // state with friendly copy and the code prefilled.
  // `signupNotice` (C13) names a plain fact about the role request that the
  // user must see once (see lib/signupRoleNotice); RoleSelection also reads
  // the persisted copy, so the param is a fast path, not the only carrier.
  RoleSelection:
    | { inviteAttachError?: string; inviteCode?: string; signupNotice?: SignupRoleNoticeKind }
    | undefined;
  // Email Pipeline v1 — public accept screen. Reachable via:
  //   tgp://invite/accept/:token
  //   https://app.trygrowthproject.com/invite/accept/:token
  AcceptInvite: { token: string };
  // Idempotent landing for a stray `tgp://auth/callback` (OAuth redirect URI).
  AuthCallback: undefined;
  // HUNT-01-124: landing for the sign-up confirmation link (`tgp://verified`).
  // `status` is derived by the linking config; session tokens are dropped.
  EmailVerified: { status?: 'confirmed' | 'link_problem' } | undefined;
  // In-app support (Crisp; initCrisp runs at app start regardless of auth).
  // Registered here so signup notices that say "contact support" can open
  // it before the user has reached Settings (#306 fix round 2). Opened in
  // pre-sign-in mode: a previous user's chat session is reset first
  // (#306 fix round 3, Opus C2).
  SupportInbox: undefined;
  // PUBLIC-SPACE-JOIN-M: a coach's public space link opened signed out (pushTapRouter opens it; the token in memory
  // only), and p4, its Join: Create account or Sign in, then back in the space.
  PublicSpacePreview: { token: string };
  PublicSpaceJoin: { token: string; name: string };
};

const Stack = createNativeStackNavigator<AuthStackParamList>();

export function PreSignInSupportInbox(props: React.ComponentProps<typeof SupportInboxScreen>) {
  return <SupportInboxScreen {...props} preSignIn />;
}

export default function AuthNavigator() {
  const root = useContext(NavigationContainerRefContext);
  useEffect(() => secondStepOpensWith(() => root?.navigate('SecondStep' as never)), [root]);
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: Colors.background },
      }}
    >
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="CreateAccount" component={CreateAccountScreen} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
      <Stack.Screen name="SecondStep" component={SecondStepScreen} />
      <Stack.Screen name="RoleSelection" component={RoleSelectionScreen} />
      <Stack.Screen name="AcceptInvite" component={AcceptInviteScreen} />
      <Stack.Screen name="AuthCallback" component={AuthCallbackScreen} />
      <Stack.Screen name="EmailVerified" component={EmailVerifiedScreen} />
      <Stack.Screen name="SupportInbox" component={PreSignInSupportInbox} />
      {/* One preview per link: a cold URL and a url event for the same link open one page (getId). */}
      <Stack.Screen name="PublicSpacePreview" component={SignedOutPublicSpacePreview} getId={({ params }) => params?.token} />
      <Stack.Screen
        name="PublicSpaceJoin"
        component={PublicSpaceJoinSheet}
        options={{ presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } }}
      />
    </Stack.Navigator>
  );
}
