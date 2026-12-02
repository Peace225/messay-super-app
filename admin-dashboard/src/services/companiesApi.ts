import axios from 'axios';
import api from './api';

export type Company = {
  id: string;
  name: string;
  description: string | null;
  telephone: string | null;
  logo_url: string | null;
  bus_image_url: string | null;
  is_active: boolean;
  is_verified: boolean;
};

export const companyStatus = (company: Company): 'pending' | 'approved' | 'suspended' =>
  company.is_active && company.is_verified ? 'approved' : company.is_verified ? 'suspended' : 'pending';

export function companyApiError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 503) return 'La gestion des compagnies est désactivée sur cet environnement ou temporairement indisponible.';
    if (error.response?.status === 401 || error.response?.status === 403) return 'Accès refusé : reconnectez-vous avec un compte administrateur autorisé.';
    return typeof error.response?.data?.message === 'string' ? error.response.data.message : 'Impossible de contacter le serveur.';
  }
  return 'Une erreur inattendue est survenue.';
}

export const companiesApi = {
  async list(signal?: AbortSignal): Promise<Company[]> {
    const response = await api.get<{ items: Company[] }>('/admin/companies', { signal });
    if (!Array.isArray(response.data?.items)) throw new Error('Réponse de liste invalide');
    return response.data.items;
  },
  async approve(id: string): Promise<Company> {
    const response = await api.patch<Company>(`/admin/companies/${encodeURIComponent(id)}/approve`);
    return response.data;
  },
  async suspend(id: string): Promise<Company> {
    const response = await api.patch<Company>(`/admin/companies/${encodeURIComponent(id)}/suspend`);
    return response.data;
  },
};
