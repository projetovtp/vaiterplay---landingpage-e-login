import { useState, useCallback } from "react";
import { gestorClientesApi } from "../../api/endpoints/gestorClientesApi";
import { useApiRequest } from "../useApiRequest";

export function useGestorClientes() {
  const { loading, erro, executar, limparErro } = useApiRequest();

  const [clientes, setClientes] = useState([]);
  const [historico, setHistorico] = useState([]);

  const listar = useCallback(
    async (params = {}) => {
      const data = await executar(() => gestorClientesApi.listar(params));
      const lista = Array.isArray(data) ? data : data?.clientes || data?.items || [];
      setClientes(lista);
      return data;
    },
    [executar]
  );

  const obterHistorico = useCallback(
    async (clienteId) => {
      const data = await executar(() => gestorClientesApi.obterHistorico(clienteId));
      const lista = Array.isArray(data) ? data : data?.historico || data?.items || [];
      setHistorico(lista);
      return data;
    },
    [executar]
  );

  return {
    clientes,
    historico,
    loading,
    erro,
    limparErro,
    listar,
    obterHistorico,
  };
}

export default useGestorClientes;