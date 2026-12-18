import api from './api';
import { LEGAL_TERMS_VERSION } from './legalLinks';
import type { AuthSession, AuthUser } from '../store/authStore';

type RegisterInput = {
  nom: string;
  telephone: string;
  password: string;
  invitationCode?: string;
  acceptedTerms: true;
  termsVersion: typeof LEGAL_TERMS_VERSION;
};

type RegisterResponse = {
  user: AuthUser;
  message: string;
};

function validateSession(value: AuthSession): AuthSession {
  if (
    !value?.user ||
    value.user.role !== 'USER' ||
    !value.user.id ||
    !value.accessToken ||
    !value.refreshToken
  ) {
    throw new Error('Session passager invalide.');
  }

  return value;
}

export const passengerAuthService = {
  async register(input: RegisterInput): Promise<RegisterResponse> {
    const { data } = await api.post<RegisterResponse>(
      '/auth/passenger/register',
      input
    );

    if (!data?.user?.id || data.user.role !== 'USER') {
      throw new Error('Création du compte non confirmée.');
    }

    return data;
  },

  async login(
    telephone: string,
    password: string
  ): Promise<AuthSession> {
    const { data } = await api.post<AuthSession>(
      '/auth/login',
      { telephone, password }
    );

    return validateSession(data);
  },
};
