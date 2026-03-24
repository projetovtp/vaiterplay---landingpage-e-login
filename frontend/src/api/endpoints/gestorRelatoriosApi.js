import apiClient from "../client";

export const gestorRelatoriosApi = {
  obterReservas: (params = {}) =>
    apiClient.get("/gestor/reservas", {
      params: {
        quadraId: params.quadraId || undefined,
        dataInicio: params.dataInicio || params.from || undefined,
        dataFim: params.dataFim || params.to || undefined,
        incluirCanceladas: true,
      },
    }),

  obterFaturamento: (params = {}) =>
    apiClient.get("/gestor/financeiro/overview", {
      params: {
        quadraId: params.quadraId || undefined,
        from: params.from || params.dataInicio || undefined,
        to: params.to || params.dataFim || undefined,
      },
    }),

  exportar: (params) =>
    apiClient.get("/gestor/relatorios/exportar", {
      params,
      responseType: "blob",
    }),
};

export default gestorRelatoriosApi;