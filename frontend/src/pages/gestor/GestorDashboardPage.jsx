import React, { useCallback, useEffect, useMemo, useState } from "react";
import apiClient from "../../api/client";
import { ErrorMessage, ConfirmacaoModal } from "../../components/ui";
import { HistoricoModal } from "../../components/modals";
import { DashboardReservas, DashboardInbox } from "../../components/dashboard";
import {
  formatarMoeda,
  formatarNomeQuadra,
  toISODate,
} from "../../utils/formatters";
import { podeCancelar } from "../../utils/validacoes";
import { gestorReservasApi } from "../../api/endpoints/gestorReservasApi";

const SUPORTE_VTP_ID = "__suporte_vtp_fixo__";

function formatDataHoraInbox(valor) {
  if (!valor) return "";

  const dt = new Date(valor);
  if (Number.isNaN(dt.getTime())) return "";

  const agora = new Date();
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const diaMsg = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());

  if (diaMsg.getTime() === hoje.getTime()) {
    return dt.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return dt.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
  });
}

function initialsFromName(nome) {
  const partes = String(nome || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (partes.length === 0) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

function normalizeConversa(item) {
  return {
    id: item?.id,
    nome: item?.nome || item?.nome_contato || "Contato",
    telefone: item?.telefone || item?.telefone_contato || "",
    waId:
      item?.waId ||
      item?.wa_id ||
      item?.telefone ||
      item?.telefone_contato ||
      "",
    ultimaMensagem:
      item?.ultimaMensagem ||
      item?.ultima_mensagem ||
      item?.last_message ||
      item?.preview ||
      "",
    hora:
      item?.hora ||
      formatDataHoraInbox(item?.updated_at || item?.data_ultima_mensagem),
    naoLidas: Number(item?.naoLidas || item?.nao_lidas || item?.unread_count || 0),
    avatar: initialsFromName(item?.nome || item?.nome_contato),
    fixo: false,
    clienteId: item?.clienteId || item?.cliente_id || null,
    status: item?.status || "lida",
    tipo: item?.tipo || "cliente",
    updated_at: item?.updated_at || item?.data_ultima_mensagem || null,
  };
}

function normalizeMensagem(item) {
  const texto =
    item?.texto || item?.mensagem || item?.body || item?.conteudo || "";

  const enviada =
    item?.enviada === true ||
    item?.from_me === true ||
    item?.is_outbound === true ||
    item?.direcao === "saida" ||
    item?.direction === "outbound";

  return {
    id:
      item?.id ||
      item?.message_id ||
      `msg-${Math.random().toString(36).slice(2)}`,
    texto,
    enviada,
    hora:
      item?.hora ||
      formatDataHoraInbox(item?.created_at || item?.sent_at || item?.updated_at),
    tipo: item?.tipo || item?.type || "texto",
  };
}

function getContatoSuporteFixo() {
  return {
    id: SUPORTE_VTP_ID,
    nome: "Suporte VaiTerPlay",
    telefone: "",
    ultimaMensagem: "Canal fixo de suporte da plataforma",
    hora: "",
    naoLidas: 0,
    avatar: "VT",
    fixo: true,
    clienteId: null,
    status: "lida",
    tipo: "suporte",
    updated_at: null,
  };
}

function getMensagensSuporteFixo() {
  return [
    {
      id: "suporte-vtp-info",
      texto: "Canal fixo do suporte VaiTerPlay.",
      enviada: false,
      hora: "",
      tipo: "texto",
    },
  ];
}

function resolverNomeGrupoQuadra(quadra) {
  return formatarNomeQuadra(quadra);
}

const GestorDashboardPage = () => {
  
  const [erro, setErro] = useState("");
  const [carregandoPainel, setCarregandoPainel] = useState(true);
  const [carregandoConversas, setCarregandoConversas] = useState(true);
  const [carregandoMensagens, setCarregandoMensagens] = useState(false);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [enviandoMensagem, setEnviandoMensagem] = useState(false);

  const [buscaMensagens, setBuscaMensagens] = useState("");
  const [filtroMensagens, setFiltroMensagens] = useState("tudo");
  const [novaMensagem, setNovaMensagem] = useState("");

  const [reservasHoje, setReservasHoje] = useState(0);
  const [pixHoje, setPixHoje] = useState(0);

  const [conversas, setConversas] = useState([]);
  const [conversaSelecionada, setConversaSelecionada] = useState(null);
  const [mensagensChat, setMensagensChat] = useState([]);

  const [historicoReservas, setHistoricoReservas] = useState([]);
  const [modalHistoricoAberto, setModalHistoricoAberto] = useState(false);
  const [contatoHistorico, setContatoHistorico] = useState(null);

  const [modalConfirmacaoAberto, setModalConfirmacaoAberto] = useState(false);
  const [reservaParaCancelar, setReservaParaCancelar] = useState(null);

  const [quadras, setQuadras] = useState([]);
  const [reservasDia, setReservasDia] = useState([]);
  const [slotsPorQuadra, setSlotsPorQuadra] = useState({});
  const [dataSelecionada, setDataSelecionada] = useState(() =>
    toISODate(new Date())
  );
  const [quadraSelecionadaId, setQuadraSelecionadaId] = useState("");

  const reportarErro = useCallback((mensagem) => {
    setErro(mensagem || "");
  }, []);

  const carregarQuadras = useCallback(async () => {
    const response = await apiClient.get("/gestor/quadras");
    const data = response?.data;
    const lista = Array.isArray(data) ? data : data?.quadras || [];

    setQuadras(lista);
    setQuadraSelecionadaId((anterior) => {
      if (
        anterior &&
        lista.some((quadra) => String(quadra.id) === String(anterior))
      ) {
        return anterior;
      }
      return "";
    });

    return lista;
  }, []);

  const carregarReservasDoDia = useCallback(
    async (dataISO) => {
      const response = await apiClient.get("/gestor/reservas", {
        params: {
          data: dataISO,
          quadraId: quadraSelecionadaId || undefined,
        },
      });

      const payload = response?.data || {};
      const reservas = Array.isArray(payload?.reservas)
        ? payload.reservas
        : Array.isArray(payload)
          ? payload
          : [];

      setReservasDia(reservas);
      setReservasHoje(reservas.length);
      return reservas;
    },
    [quadraSelecionadaId]
  );

  const carregarFinanceiroHoje = useCallback(
    async (dataISO) => {
      const response = await apiClient.get("/gestor/financeiro/transacoes", {
        params: {
          from: dataISO,
          to: dataISO,
          quadraId: quadraSelecionadaId || undefined,
        },
      });

      const data = response?.data;
      const lista = Array.isArray(data) ? data : data?.transacoes || [];
      const totalRecebido = lista.reduce(
        (acc, item) => acc + Number(item?.valor_total || item?.valor || 0),
        0
      );

      setPixHoje(totalRecebido);
      return totalRecebido;
    },
    [quadraSelecionadaId]
  );

  const carregarSlotsDashboard = useCallback(
  async (dataISO, quadrasLista = []) => {
    const listaBase = (Array.isArray(quadrasLista) ? quadrasLista : []).filter(
      (quadra) =>
        !quadraSelecionadaId ||
        String(quadra.id) === String(quadraSelecionadaId)
    );

    const resultado = {};

    await Promise.all(
      listaBase.map(async (quadra) => {
        try {
          const response = await apiClient.get("/gestor/agenda/slots", {
            params: {
              quadraId: quadra.id,
              periodo: "intervalo",
              dataInicio: dataISO,
              dataFim: dataISO,
              filtro: "todas",
            },
          });

          const data = response?.data;
          const dia = Array.isArray(data?.dias) ? data.dias[0] : null;
          resultado[quadra.id] = Array.isArray(dia?.slots) ? dia.slots : [];
        } catch (error) {
          console.error(
            `[DASH/SLOTS] Erro ao buscar slots da quadra ${quadra.id}:`,
            error
          );
          resultado[quadra.id] = [];
        }
      })
    );

    setSlotsPorQuadra(resultado);
    return resultado;
  },
  [quadraSelecionadaId]
);

  const carregarPainelReservas = useCallback(async () => {
    try {
      setCarregandoPainel(true);
      reportarErro("");

      const quadrasLista = await carregarQuadras();

      await Promise.all([
        carregarReservasDoDia(dataSelecionada),
        carregarFinanceiroHoje(dataSelecionada),
        carregarSlotsDashboard(dataSelecionada, quadrasLista),
      ]);
    } catch (error) {
      console.error("[DASHBOARD] Erro ao carregar painel:", error);
      reportarErro(
        error?.response?.data?.error || "Erro ao carregar dashboard."
      );
    } finally {
      setCarregandoPainel(false);
    }
  }, [
    carregarQuadras,
    carregarReservasDoDia,
    carregarFinanceiroHoje,
    carregarSlotsDashboard,
    dataSelecionada,
    reportarErro,
  ]);

  const carregarConversas = useCallback(async () => {
    try {
      setCarregandoConversas(true);
      reportarErro("");

      const response = await apiClient.get("/gestor/conversas", {
        params: {
          busca: buscaMensagens || undefined,
          filtro:
            filtroMensagens === "nao-lidas"
              ? "nao-lidas"
              : filtroMensagens === "pendentes"
                ? "pendentes"
                : "tudo",
        },
      });

      const data = response?.data;
      const listaApi = Array.isArray(data) ? data : data?.conversas || [];
      const itensApi = listaApi.map(normalizeConversa);
      const itens = [getContatoSuporteFixo(), ...itensApi];

      setConversas(itens);
      setConversaSelecionada((anterior) => {
        if (anterior) {
          const atualizada = itens.find((item) => item.id === anterior.id);
          if (atualizada) return atualizada;
        }
        return itens.find((item) => !item.fixo) || itens[0] || null;
      });
    } catch (error) {
      console.error("[DASH/CONVERSAS] Erro:", error);
      reportarErro(
        error?.response?.data?.error || "Erro ao carregar conversas."
      );
      const suporte = getContatoSuporteFixo();
      setConversas([suporte]);
      setConversaSelecionada(suporte);
    } finally {
      setCarregandoConversas(false);
    }
  }, [buscaMensagens, filtroMensagens, reportarErro]);

  const carregarMensagens = useCallback(
    async (conversaId) => {
      if (!conversaId) {
        setMensagensChat([]);
        return;
      }

      if (conversaId === SUPORTE_VTP_ID) {
        setMensagensChat(getMensagensSuporteFixo());
        return;
      }

      try {
        setCarregandoMensagens(true);
        reportarErro("");

        const response = await apiClient.get(
          `/gestor/conversas/${conversaId}/mensagens`
        );
        const data = response?.data;
        const listaApi = Array.isArray(data) ? data : data?.mensagens || [];
        setMensagensChat(listaApi.map(normalizeMensagem));
      } catch (error) {
        console.error("[DASH/MENSAGENS] Erro:", error);
        reportarErro(
          error?.response?.data?.error || "Erro ao carregar mensagens."
        );
        setMensagensChat([]);
      } finally {
        setCarregandoMensagens(false);
      }
    },
    [reportarErro]
  );

  const atualizarPainelAposReserva = useCallback(async () => {
  try {
    const quadrasAtuais = Array.isArray(quadras) ? quadras : [];

    await Promise.all([
      carregarReservasDoDia(dataSelecionada),
      carregarFinanceiroHoje(dataSelecionada),
      carregarSlotsDashboard(dataSelecionada, quadrasAtuais),
    ]);
  } catch (error) {
    console.error("[DASHBOARD/ATUALIZAR] Erro:", error);
    reportarErro(
      error?.response?.data?.error || "Erro ao atualizar dashboard."
    );
  }
}, [
  carregarReservasDoDia,
  carregarFinanceiroHoje,
  carregarSlotsDashboard,
  dataSelecionada,
  quadras,
  reportarErro,
]);
  useEffect(() => {
    carregarPainelReservas();
  }, [carregarPainelReservas]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      carregarConversas();
    }, 250);

    return () => window.clearTimeout(timeout);
  }, [carregarConversas]);

  useEffect(() => {
    if (conversaSelecionada?.id) {
      carregarMensagens(conversaSelecionada.id);
    } else {
      setMensagensChat([]);
    }
  }, [carregarMensagens, conversaSelecionada?.id]);

  const { gruposComSlots, taxaOcupacao } = useMemo(() => {
    const gruposMap = new Map();
    const quadrasFiltradas = quadras.filter(
      (quadra) =>
        !quadraSelecionadaId ||
        String(quadra.id) === String(quadraSelecionadaId)
    );

    for (const quadra of quadrasFiltradas) {
      const nomeGrupo = resolverNomeGrupoQuadra(quadra);
      const totalQuadrasItem = Number(
        quadra.quantidadeQuadras || quadra.quantidade_quadras || 1
      );
      const slots = Array.isArray(slotsPorQuadra[quadra.id])
        ? slotsPorQuadra[quadra.id]
        : [];

      if (!gruposMap.has(nomeGrupo)) {
        gruposMap.set(nomeGrupo, {
          nomeGrupo,
          quadrasGrupo: [quadra],
          totalQuadras: 0,
          slotsMap: new Map(),
        });
      }

      const grupo = gruposMap.get(nomeGrupo);
      grupo.totalQuadras += totalQuadrasItem;

      if (!grupo.quadrasGrupo.some((item) => String(item.id) === String(quadra.id))) {
        grupo.quadrasGrupo.push(quadra);
      }

      for (const slot of slots) {
        const horaInicio = String(slot.hora_inicio || slot.hora || "").slice(0, 5);
        const horaFim = String(slot.hora_fim || "").slice(0, 5);
        const key = horaInicio;

        if (!grupo.slotsMap.has(key)) {
          grupo.slotsMap.set(key, {
            hora: horaInicio,
            hora_fim: horaFim,
            disponiveis: 0,
            reservadasPagas: 0,
            reservadasPendentes: 0,
            bloqueadas: 0,
            total: 0,
            reservas: [],
            bloqueios: [],
            preco_hora: Number(slot.preco_hora || 0),
            data: slot.data || dataSelecionada,
          });
        }

        const agregado = grupo.slotsMap.get(key);
        agregado.total += Number(slot.quantidade_total || totalQuadrasItem || 1);
        agregado.disponiveis += Number(slot.quantidade_disponivel || 0);
        agregado.bloqueadas += Number(slot.quantidade_bloqueada || 0);
        agregado.preco_hora = Number(slot.preco_hora || agregado.preco_hora || 0);

        const reservasDoHorario = reservasDia
          .filter((reserva) => {
            const horaReserva = String(reserva?.hora || "").slice(0, 5);
            const reservaQuadraId = reserva?.quadra?.id || reserva?.quadra_id;
            return (
              String(reservaQuadraId) === String(quadra.id) &&
              horaReserva === horaInicio
            );
          })
          .map((reserva) => ({
            ...reserva,
            quadra: reserva?.quadra || quadra,
            nome:
              reserva?.nome ||
              reserva?.usuario_nome ||
              reserva?.user_name ||
              "Cliente",
            pago_via_pix:
              reserva?.pago_via_pix === true ||
              String(reserva?.status_pagamento || "").toUpperCase() === "PAGO",
            preco_total: Number(reserva?.preco_total || reserva?.valor || 0),
          }));

        agregado.reservas.push(...reservasDoHorario);
        agregado.reservadasPagas += reservasDoHorario.filter(
          (reserva) => reserva.pago_via_pix
        ).length;
        agregado.reservadasPendentes += reservasDoHorario.filter(
          (reserva) => !reserva.pago_via_pix
        ).length;
      }
    }

    const grupos = Array.from(gruposMap.values()).map((grupo) => ({
      nomeGrupo: grupo.nomeGrupo,
      quadrasGrupo: grupo.quadrasGrupo,
      totalQuadras: grupo.totalQuadras,
      slotsAgregados: Array.from(grupo.slotsMap.values()).sort((a, b) =>
        String(a.hora).localeCompare(String(b.hora))
      ),
    }));

    const totalCapacidade = grupos.reduce(
      (acc, grupo) =>
        acc +
        grupo.slotsAgregados.reduce(
          (sum, slot) => sum + Number(slot.total || 0),
          0
        ),
      0
    );

    const totalReservado = grupos.reduce(
      (acc, grupo) =>
        acc +
        grupo.slotsAgregados.reduce(
          (sum, slot) =>
            sum +
            Number(slot.reservadasPagas || 0) +
            Number(slot.reservadasPendentes || 0),
          0
        ),
      0
    );

    return {
      gruposComSlots: grupos,
      taxaOcupacao:
        totalCapacidade > 0
          ? Math.round((totalReservado / totalCapacidade) * 100)
          : 0,
    };
  }, [dataSelecionada, quadraSelecionadaId, quadras, reservasDia, slotsPorQuadra]);

  const contatosComNaoLidas = useMemo(
    () => conversas.filter((contato) => Number(contato.naoLidas || 0) > 0).length,
    [conversas]
  );

  const abrirHistoricoContato = useCallback(
    async (contato) => {
      if (!contato) return;

      try {
        setContatoHistorico(contato);
        setModalHistoricoAberto(true);
        setCarregandoHistorico(true);
        setHistoricoReservas([]);
        reportarErro("");

        const idHistorico = contato.clienteId || contato.id;
        const response = await apiClient.get(
          `/gestor/clientes/${idHistorico}/historico-reservas`
        );
        const data = response?.data;
        setHistoricoReservas(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error("[DASH/HISTORICO] Erro:", error);
        reportarErro(
          error?.response?.data?.error ||
            "Erro ao carregar histórico do cliente."
        );
        setHistoricoReservas([]);
      } finally {
        setCarregandoHistorico(false);
      }
    },
    [reportarErro]
  );

  const enviarMensagem = useCallback(async () => {
    const texto = String(novaMensagem || "").trim();
    if (!conversaSelecionada?.id || !texto) return;

    if (conversaSelecionada.id === SUPORTE_VTP_ID) {
      reportarErro("O canal fixo do suporte ainda não está integrado ao envio direto.");
      return;
    }

    const tempId = `tmp-${Date.now()}`;

    setMensagensChat((anterior) => [
      ...anterior,
      {
        id: tempId,
        texto,
        enviada: true,
        hora: new Date().toLocaleTimeString("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        tipo: "texto",
      },
    ]);
    setNovaMensagem("");

    try {
      setEnviandoMensagem(true);
      reportarErro("");

      await apiClient.post(
        `/gestor/conversas/${conversaSelecionada.id}/mensagens`,
        { texto }
      );

      await carregarMensagens(conversaSelecionada.id);
      await carregarConversas();
    } catch (error) {
      console.error("[DASH/ENVIAR MENSAGEM] Erro:", error);
      reportarErro(error?.response?.data?.error || "Erro ao enviar mensagem.");
      setMensagensChat((anterior) => anterior.filter((msg) => msg.id !== tempId));
    } finally {
      setEnviandoMensagem(false);
    }
  }, [
    carregarConversas,
    carregarMensagens,
    conversaSelecionada?.id,
    novaMensagem,
    reportarErro,
  ]);

  const confirmarCancelamento = useCallback(async () => {
    if (!reservaParaCancelar) return;

    try {
      await gestorReservasApi.cancelar(reservaParaCancelar.id);

      setHistoricoReservas((anterior) =>
        anterior.map((item) =>
          item.id === reservaParaCancelar.id
            ? { ...item, status: "canceled" }
            : item
        )
      );

      setModalConfirmacaoAberto(false);
      setReservaParaCancelar(null);
      await atualizarPainelAposReserva();
    } catch (error) {
      console.error("[DASH/CANCELAR HISTORICO] Erro:", error);
      reportarErro(error?.response?.data?.error || "Erro ao cancelar reserva.");
    }
  }, [atualizarPainelAposReserva, reportarErro, reservaParaCancelar]);

  const historicoNormalizado = useMemo(
    () =>
      historicoReservas.map((item) => ({
        ...item,
        tipoQuadra: item?.tipoQuadra || resolverNomeGrupoQuadra(item?.quadra),
        valor: Number(item?.valor || item?.preco_total || 0),
        status: item?.status || "pending",
      })),
    [historicoReservas]
  );

  return (
    <div
      className="page"
      style={{
        height: "calc(100vh - 120px)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <ErrorMessage mensagem={erro} onDismiss={() => reportarErro("")} />

      <div className="dash-grid">
        <div className="card dash-kpi">
          <div className="dash-kpi-label">Reservas para hoje</div>
          <div className="dash-kpi-value">{reservasHoje}</div>
        </div>

        <div className="card dash-kpi">
          <div className="dash-kpi-label">Total Recebido Hoje</div>
          <div className="dash-kpi-value">{formatarMoeda(pixHoje)}</div>
        </div>

        <div className="card dash-kpi">
          <div className="dash-kpi-label">Taxa de ocupação das quadras</div>
          <div className="dash-kpi-value">{taxaOcupacao}%</div>
        </div>

        <DashboardReservas
          dataSelecionada={dataSelecionada}
          onDataChange={setDataSelecionada}
          quadraSelecionadaId={quadraSelecionadaId}
          onQuadraChange={setQuadraSelecionadaId}
          gruposComSlots={gruposComSlots}
          carregandoReservas={carregandoPainel}
          quadras={quadras}
          onReservaChanged={atualizarPainelAposReserva}
        />

        <DashboardInbox
          buscaMensagens={buscaMensagens}
          onBuscaMensagensChange={setBuscaMensagens}
          filtroMensagens={filtroMensagens}
          onFiltroMensagensChange={setFiltroMensagens}
          conversas={conversas}
          conversaSelecionada={conversaSelecionada}
          onSelecionarConversa={setConversaSelecionada}
          mensagensChat={mensagensChat}
          carregandoConversas={carregandoConversas}
          carregandoMensagens={carregandoMensagens}
          novaMensagem={novaMensagem}
          onNovaMensagemChange={setNovaMensagem}
          enviandoMensagem={enviandoMensagem}
          onEnviarMensagem={enviarMensagem}
          onAbrirHistorico={abrirHistoricoContato}
          onErro={reportarErro}
          onTicketAberto={carregarConversas}
          contatosComNaoLidas={contatosComNaoLidas}
        />
      </div>

      <HistoricoModal
        aberto={modalHistoricoAberto}
        subtitulo={
          contatoHistorico
            ? `${contatoHistorico.nome} • ${contatoHistorico.telefone}`
            : ""
        }
        infoTelefone={contatoHistorico?.telefone}
        historico={historicoNormalizado}
        carregando={carregandoHistorico}
        onFechar={() => {
          setModalHistoricoAberto(false);
          setContatoHistorico(null);
          setHistoricoReservas([]);
        }}
        onCancelar={(reserva) => {
          setReservaParaCancelar(reserva);
          setModalConfirmacaoAberto(true);
        }}
        podeCancelar={podeCancelar}
      />

      <ConfirmacaoModal
        aberto={modalConfirmacaoAberto}
        reserva={reservaParaCancelar}
        onFechar={() => {
          setModalConfirmacaoAberto(false);
          setReservaParaCancelar(null);
        }}
        onConfirmar={confirmarCancelamento}
      />
    </div>
  );
};

export default GestorDashboardPage;