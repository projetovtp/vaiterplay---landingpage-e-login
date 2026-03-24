import { useState, useCallback } from "react";
import { gestorDashboardApi } from "../../api/endpoints/gestorDashboardApi";
import { useApiRequest } from "../useApiRequest";

const TTL_CURTO = 2 * 60 * 1000;
const TTL_MEDIO = 5 * 60 * 1000;

function serializarParams(params = {}) {
  const entries = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .sort(([a], [b]) => a.localeCompare(b));

  if (!entries.length) return "default";
  return JSON.stringify(Object.fromEntries(entries));
}

export function useGestorDashboard() {
  const { loading, erro, executar, limparErro, invalidarCache } = useApiRequest();

  const [kpis, setKpis] = useState(null);
  const [contatos, setContatos] = useState([]);
  const [mensagens, setMensagens] = useState([]);

  const obterKpis = useCallback(async (opcoes = {}) => {
    const { forcar = false } = opcoes;

    const data = await executar(
      () => gestorDashboardApi.obterKpis(),
      {
        chave: "gestor:dashboard:kpis",
        ttl: TTL_CURTO,
        forcar,
      },
    );

    setKpis(data ?? null);
    return data;
  }, [executar]);

  const obterContatos = useCallback(async (params = {}, opcoes = {}) => {
    const { forcar = false } = opcoes;
    const chave = `gestor:dashboard:contatos:${serializarParams(params)}`;

    const data = await executar(
      () => gestorDashboardApi.obterContatos(params),
      {
        chave,
        ttl: TTL_CURTO,
        forcar,
      },
    );

    const lista = Array.isArray(data) ? data : data?.conversas || [];
    setContatos(lista);
    return data;
  }, [executar]);

  const obterMensagensPorContato = useCallback(async (params = {}, opcoes = {}) => {
    const { forcar = false } = opcoes;
    const conversaId = params?.conversaId || params?.contatoId || params?.id || "";

    if (!conversaId) {
      throw new Error("conversaId é obrigatório");
    }

    const chave = `gestor:dashboard:mensagens:${conversaId}`;

    const data = await executar(
      () => gestorDashboardApi.obterMensagensPorContato(params),
      {
        chave,
        ttl: TTL_MEDIO,
        forcar,
      },
    );

    const lista = Array.isArray(data) ? data : data?.mensagens || [];
    setMensagens(lista);
    return data;
  }, [executar]);

  return {
    kpis,
    contatos,
    mensagens,
    loading,
    erro,
    limparErro,
    invalidarCache,
    obterKpis,
    obterContatos,
    obterMensagensPorContato,
  };
}