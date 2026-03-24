import apiClient from "../client";

export const gestorDashboardApi = {
  obterKpis: () => apiClient.get("/gestor/dashboard/kpis"),

  obterContatos: (params = {}) =>
    apiClient.get("/gestor/conversas", { params }),

  obterMensagensPorContato: (params = {}) => {
    const conversaId =
      params?.conversaId || params?.contatoId || params?.id || "";

    if (!conversaId) {
      return Promise.reject(new Error("conversaId é obrigatório"));
    }

    return apiClient.get(`/gestor/conversas/${conversaId}/mensagens`);
  },
};