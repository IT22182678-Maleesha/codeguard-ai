import axios from "axios";

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export const api = axios.create({ baseURL: "/api/v1", timeout: 5000, withCredentials: true });
api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

export interface DashboardSummary {
  reviewCount: number;
  issueCount: number;
  repositoryCount: number;
  recentReviews: { id: string; title: string; status: string; createdAt: string; score: { overall: number } | null; _count: { issues: number } }[];
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const { data } = await api.get<{ data: DashboardSummary }>("/dashboard/summary");
  return data.data;
}
