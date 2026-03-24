import { useCallback, useEffect, useMemo, useState } from "react";
import { adminDashboardApi } from "../../api/endpoints/adminDashboardApi";

function toIsoDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function sortByDateDesc(items, field = "updated_at") {
  return [...(items || [])].sort((a, b) => {
    const da = new Date(a?.[field] || 0).getTime();
    const db = new Date(b?.[field] || 0).getTime();
    return db - da;
  });
}

function normalizarConversa(item = {}) {
  return {
    id: item.id,
    nome: item.nome || item.nome_contato || "Contato",
    telefone: item.telefone || item.telefone_contato || "",
    ultimaMensagem: item.ultimaMensagem || item.ultima_mensagem || "",
    hora: item.hora || "",
    naoLidas: Number(item.naoLidas || item.nao_lidas || 0),
    avatar: item.avatar || null,
    tipo: item.tipo || item.tipo_conversa || "cliente",
    status: item.status || "pendente",
    clienteId: item.clienteId || item.cliente_id || item.cliente_ref || null,
    gestorId: item.gestorId || item.gestor_id || null,
    gestorNome: item.gestorNome || item.gestor_nome || "",
    empresaId: item.empresaId || item.empresa_id || null,
    empresaNome: item.empresaNome || item.empresa_nome || "",
    updated_at: toIsoDate(
      item.updated_at || item.ultima_mensagem_em || item.created_at
    ),
  };
}

function normalizarMensagem(item = {}) {
  const remetenteTipo = String(item.remetente_tipo || "").toLowerCase();
  const enviada =
    item.enviada === true ||
    remetenteTipo === "admin" ||
    remetenteTipo === "suporte";

  return {
    id: item.id,
    texto: item.texto || item.mensagem || "",
    enviada,
    hora: item.hora || "",
    created_at: toIsoDate(item.created_at),
    remetente_tipo: remetenteTipo,
  };
}

function normalizarTicket(item = {}) {
  return {
    id: item.id,
    protocolo:
      item.protocolo ||
      `TKT-${String(item.id || "").replace(/-/g, "").slice(0, 8).toUpperCase()}`,
    status: item.status || "aberto",
    descricao: item.descricao || "",
    gestorId: item.gestorId || item.gestor_id || null,
    gestorNome: item.gestorNome || item.gestor_nome || "",
    empresaId: item.empresaId || item.empresa_id || null,
    empresaNome: item.empresaNome || item.empresa_nome || "",
    created_at: toIsoDate(item.created_at),
    updated_at: toIsoDate(item.updated_at || item.created_at),
  };
}

export function useAdminDashboard() {
  const [loadingInicial, setLoadingInicial] = useState(true);
  const [loadingConversas, setLoadingConversas] = useState(false);
  const [loadingMensagens, setLoadingMensagens] = useState(false);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [enviandoMensagem, setEnviandoMensagem] = useState(false);
  const [atualizandoTicketId, setAtualizandoTicketId] = useState(null);
  const [error, setError] = useState("");

  const [conversas, setConversas] = useState([]);
  const [conversaAtiva, setConversaAtiva] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [tickets, setTickets] = useState([]);

  const [filtrosConversas, setFiltrosConversas] = useState({
    busca: "",
    filtro: "tudo",
  });

  const [filtrosTickets, setFiltrosTickets] = useState({
    status: "",
    busca: "",
  });

  const carregarConversas = useCallback(
    async (paramsOverride) => {
      setLoadingConversas(true);

      try {
        const params = {
          ...filtrosConversas,
          ...(paramsOverride || {}),
        };

        const response = await adminDashboardApi.listarConversas(params);
        const items = (response?.data?.items || []).map(normalizarConversa);
        const ordenadas = sortByDateDesc(items, "updated_at");

        setConversas(ordenadas);
        return ordenadas;
      } finally {
        setLoadingConversas(false);
      }
    },
    [filtrosConversas]
  );

  const carregarTickets = useCallback(
    async (paramsOverride) => {
      setLoadingTickets(true);

      try {
        const params = {
          ...filtrosTickets,
          ...(paramsOverride || {}),
        };

        const response = await adminDashboardApi.listarTickets(params);
        const items = (response?.data?.items || []).map(normalizarTicket);
        const ordenados = sortByDateDesc(items, "updated_at");

        setTickets(ordenados);
        return ordenados;
      } finally {
        setLoadingTickets(false);
      }
    },
    [filtrosTickets]
  );

  const carregarMensagens = useCallback(async (conversaId) => {
    if (!conversaId) {
      setConversaAtiva(null);
      setMensagens([]);
      return null;
    }

    setLoadingMensagens(true);

    try {
      const response = await adminDashboardApi.obterMensagens(conversaId);
      const conversa = normalizarConversa(response?.data?.conversa || {});
      const lista = (response?.data?.mensagens || []).map(normalizarMensagem);

      setConversaAtiva(conversa);
      setMensagens(lista);

      setConversas((prev) =>
        sortByDateDesc(
          prev.map((item) =>
            item.id === conversa.id
              ? {
                  ...item,
                  ...conversa,
                  naoLidas: 0,
                }
              : item
          ),
          "updated_at"
        )
      );

      return {
        conversa,
        mensagens: lista,
      };
    } finally {
      setLoadingMensagens(false);
    }
  }, []);

  const carregarTudo = useCallback(async () => {
    setLoadingInicial(true);
    setError("");

    try {
      const [listaConversas] = await Promise.all([
        carregarConversas(),
        carregarTickets(),
      ]);

      const conversaIdAtual = conversaAtiva?.id;
      const primeiraConversa =
        (listaConversas || []).find((item) => item.id === conversaIdAtual) ||
        (listaConversas || [])[0] ||
        null;

      if (primeiraConversa?.id) {
        await carregarMensagens(primeiraConversa.id);
      } else {
        setConversaAtiva(null);
        setMensagens([]);
      }
    } catch (err) {
      console.error("[useAdminDashboard] Erro ao carregar dashboard:", err);
      setError(
        err?.response?.data?.error ||
          err?.message ||
          "Erro ao carregar dashboard do admin."
      );
    } finally {
      setLoadingInicial(false);
    }
  }, [carregarConversas, carregarTickets, carregarMensagens, conversaAtiva?.id]);

  useEffect(() => {
    carregarTudo();
  }, [carregarTudo]);

  const selecionarConversa = useCallback(
    async (conversa) => {
      if (!conversa?.id) return;

      setError("");

      try {
        await carregarMensagens(conversa.id);
      } catch (err) {
        console.error("[useAdminDashboard] Erro ao abrir conversa:", err);
        setError(
          err?.response?.data?.error ||
            err?.message ||
            "Erro ao abrir conversa."
        );
      }
    },
    [carregarMensagens]
  );

  const enviarMensagem = useCallback(
    async (texto) => {
      const mensagem = String(texto || "").trim();
      if (!mensagem || !conversaAtiva?.id) return false;

      setEnviandoMensagem(true);
      setError("");

      try {
        const response = await adminDashboardApi.enviarMensagem(conversaAtiva.id, {
          texto: mensagem,
        });

        const novaMensagem = normalizarMensagem(response?.data?.mensagem || {});
        const agoraIso = new Date().toISOString();

        setMensagens((prev) => [...prev, novaMensagem]);

        setConversaAtiva((prev) =>
          prev
            ? {
                ...prev,
                ultimaMensagem: mensagem,
                updated_at: agoraIso,
              }
            : prev
        );

        setConversas((prev) => {
          const base = prev.filter((item) => item.id !== conversaAtiva.id);
          const atualizada = {
            ...(prev.find((item) => item.id === conversaAtiva.id) || {}),
            ...conversaAtiva,
            ultimaMensagem: mensagem,
            updated_at: agoraIso,
            naoLidas: 0,
          };

          return sortByDateDesc([atualizada, ...base], "updated_at");
        });

        return true;
      } catch (err) {
        console.error("[useAdminDashboard] Erro ao enviar mensagem:", err);
        setError(
          err?.response?.data?.error ||
            err?.message ||
            "Erro ao enviar mensagem."
        );
        return false;
      } finally {
        setEnviandoMensagem(false);
      }
    },
    [conversaAtiva]
  );

  const atualizarTicket = useCallback(async (ticketId, payload) => {
    if (!ticketId) return null;

    setAtualizandoTicketId(ticketId);
    setError("");

    try {
      const response = await adminDashboardApi.atualizarTicket(ticketId, payload);
      const ticketAtualizado = normalizarTicket(
        response?.data?.ticket || response?.data || {}
      );

      setTickets((prev) =>
        sortByDateDesc(
          prev.map((item) =>
            item.id === ticketId ? { ...item, ...ticketAtualizado } : item
          ),
          "updated_at"
        )
      );

      return ticketAtualizado;
    } catch (err) {
      console.error("[useAdminDashboard] Erro ao atualizar ticket:", err);
      setError(
        err?.response?.data?.error ||
          err?.message ||
          "Erro ao atualizar ticket."
      );
      return null;
    } finally {
      setAtualizandoTicketId(null);
    }
  }, []);

  const estatisticas = useMemo(() => {
    const totalConversas = conversas.length;
    const conversasNaoLidas = conversas.reduce(
      (acc, item) => acc + Number(item.naoLidas || 0),
      0
    );

    const ticketsAbertos = tickets.filter((item) =>
      ["aberto", "pendente", "em_andamento"].includes(
        String(item.status || "").toLowerCase()
      )
    ).length;

    const ticketsFechados = tickets.filter((item) =>
      ["resolvido", "fechado", "cancelado"].includes(
        String(item.status || "").toLowerCase()
      )
    ).length;

    return {
      totalConversas,
      conversasNaoLidas,
      ticketsAbertos,
      ticketsFechados,
    };
  }, [conversas, tickets]);

  return {
    loadingInicial,
    loadingConversas,
    loadingMensagens,
    loadingTickets,
    enviandoMensagem,
    atualizandoTicketId,
    error,

    conversas,
    conversaAtiva,
    mensagens,
    tickets,
    estatisticas,

    filtrosConversas,
    setFiltrosConversas,
    filtrosTickets,
    setFiltrosTickets,

    carregarTudo,
    carregarConversas,
    carregarTickets,
    carregarMensagens,
    selecionarConversa,
    enviarMensagem,
    atualizarTicket,
  };
}

export default useAdminDashboard;