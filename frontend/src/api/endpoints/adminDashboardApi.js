import apiClient from "../client";

export const adminDashboardApi = {
  listarConversas: (params = {}) =>
    apiClient.get("/admin/conversas", { params }),

  obterMensagens: (conversaId) =>
    apiClient.get(`/admin/conversas/${conversaId}/mensagens`),

  enviarMensagem: (conversaId, payload) =>
    apiClient.post(`/admin/conversas/${conversaId}/mensagens`, payload),

  listarTickets: (params = {}) =>
    apiClient.get("/admin/tickets", { params }),

  atualizarTicket: (ticketId, payload) =>
    apiClient.patch(`/admin/tickets/${ticketId}`, payload),
};

export default adminDashboardApi;