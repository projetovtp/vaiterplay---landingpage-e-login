import { useState, useCallback } from "react";
import { gestorRelatoriosApi } from "../../api/endpoints/gestorRelatoriosApi";
import { useApiRequest } from "../useApiRequest";

export function useGestorRelatorios() {
  const { loading, erro, executar, limparErro } = useApiRequest();

  const [reservas, setReservas] = useState([]);
  const [faturamento, setFaturamento] = useState(null);

  const obterReservas = useCallback(
    async (params = {}) => {
      const data = await executar(() =>
        gestorRelatoriosApi.obterReservas(params)
      );
      setReservas(Array.isArray(data) ? data : []);
      return data;
    },
    [executar]
  );

  const obterFaturamento = useCallback(
    async (params = {}) => {
      const data = await executar(() =>
        gestorRelatoriosApi.obterFaturamento(params)
      );
      setFaturamento(data);
      return data;
    },
    [executar]
  );

  const exportar = useCallback(
    async (params = {}) => {
      return await executar(() => gestorRelatoriosApi.exportar(params));
    },
    [executar]
  );

  return {
    reservas,
    faturamento,
    loading,
    erro,
    limparErro,
    obterReservas,
    obterFaturamento,
    exportar,
  };
}

export default useGestorRelatorios;