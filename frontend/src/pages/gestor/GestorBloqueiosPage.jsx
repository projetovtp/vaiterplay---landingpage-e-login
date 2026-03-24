import React, { useEffect, useMemo, useState } from "react";
import { useGestorAgenda, useGestorQuadras } from "../../hooks/api";
import { useAuth } from "../../context/AuthContext";
import { ErrorMessage } from "../../components/ui";

const NOMES_MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function formatDateBR(yyyyMmDd) {
  if (!yyyyMmDd) return "—";
  const [y, m, d] = String(yyyyMmDd).slice(0, 10).split("-");
  if (!y || !m || !d) return yyyyMmDd;
  return `${d}/${m}/${y}`;
}

function toIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatHour(hhmmss) {
  return String(hhmmss || "").slice(0, 5);
}

function buildHours() {
  return Array.from({ length: 24 }, (_, index) => {
    const value = `${String(index).padStart(2, "0")}:00`;
    return { label: value, value };
  });
}

function endHourOptions(startHour) {
  const hours = buildHours();
  if (!startHour) return hours.slice(1);
  const startIndex = hours.findIndex((item) => item.value === startHour);
  return hours.slice(startIndex + 1);
}

function mapQuadraNome(quadra) {
  if (!quadra) return "Quadra";
  if (quadra.nome) return quadra.nome;
  if (quadra.apelido) return quadra.apelido;

  const estrutura = quadra.estrutura || quadra.tipo || "Quadra";
  const modalidade = Array.isArray(quadra.modalidades) && quadra.modalidades.length > 0
    ? quadra.modalidades[0]
    : quadra.modalidade || "";

  return modalidade ? `${estrutura} - ${modalidade}` : estrutura;
}

function buildCalendarDays(currentMonth, bloqueios) {
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const daysInMonth = lastDay.getDate();
  const initialWeekday = firstDay.getDay();

  const blocksByDate = new Map();
  (bloqueios || []).forEach((item) => {
    const list = blocksByDate.get(item.data) || [];
    list.push(item);
    blocksByDate.set(item.data, list);
  });

  const days = [];

  for (let i = 0; i < initialWeekday; i += 1) {
    days.push(null);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, month, day);
    const iso = toIsoDate(date);
    const items = blocksByDate.get(iso) || [];
    const blockedCount = items.reduce(
      (acc, item) => acc + Number(item.quantidade_bloqueada || item.quantidadeBloqueada || 1),
      0,
    );

    days.push({
      iso,
      day,
      items,
      blockedCount,
      hasBlocks: items.length > 0,
    });
  }

  return days;
}

export default function GestorBloqueiosPage() {
  const { usuario } = useAuth();
  const { listar: listarQuadras } = useGestorQuadras();
  const { listarBloqueios, criarBloqueiosLote, excluirBloqueio } = useGestorAgenda();

  const [quadras, setQuadras] = useState([]);
  const [quadraSelecionadaId, setQuadraSelecionadaId] = useState("");
  const [bloqueios, setBloqueios] = useState([]);
  const [mesAtual, setMesAtual] = useState(new Date());
  const [dataSelecionada, setDataSelecionada] = useState("");
  const [horaInicio, setHoraInicio] = useState("08:00");
  const [horaFim, setHoraFim] = useState("09:00");
  const [quantidadeBloqueada, setQuantidadeBloqueada] = useState(1);
  const [motivo, setMotivo] = useState("");
  const [bloquearDiaInteiro, setBloquearDiaInteiro] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [removendoId, setRemovendoId] = useState("");
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");

  useEffect(() => {
    if (!usuario) return;
    carregarQuadras();
  }, [usuario]);

  useEffect(() => {
    if (!quadraSelecionadaId) {
      setBloqueios([]);
      return;
    }
    carregarBloqueios();
  }, [quadraSelecionadaId]);

  useEffect(() => {
    if (!dataSelecionada) {
      setDataSelecionada(toIsoDate(new Date()));
    }
  }, [dataSelecionada]);

  async function carregarQuadras() {
    try {
      setCarregando(true);
      setErro("");
      const data = await listarQuadras();
      const lista = Array.isArray(data) ? data : [];
      setQuadras(lista);

      if (!quadraSelecionadaId && lista.length > 0) {
        setQuadraSelecionadaId(lista[0].id);
      }
    } catch (err) {
      console.error("[GESTOR/BLOQUEIOS] Erro ao carregar quadras:", err);
      setErro("Erro ao carregar quadras.");
    } finally {
      setCarregando(false);
    }
  }

  async function carregarBloqueios() {
    if (!quadraSelecionadaId) return;
    try {
      setCarregando(true);
      setErro("");
      const data = await listarBloqueios({ quadraId: quadraSelecionadaId });
      setBloqueios(data?.bloqueios || []);
    } catch (err) {
      console.error("[GESTOR/BLOQUEIOS] Erro ao carregar bloqueios:", err);
      setErro(err?.response?.data?.error || "Erro ao carregar bloqueios.");
    } finally {
      setCarregando(false);
    }
  }

  const quadraSelecionada = useMemo(
    () => quadras.find((item) => item.id === quadraSelecionadaId) || null,
    [quadras, quadraSelecionadaId],
  );

  const quantidadeTotal = Number(
    quadraSelecionada?.quantidadeQuadras || quadraSelecionada?.quantidade_quadras || 1,
  );

  const calendarDays = useMemo(
    () => buildCalendarDays(mesAtual, bloqueios),
    [mesAtual, bloqueios],
  );

  const bloqueiosDoDia = useMemo(
    () => bloqueios.filter((item) => item.data === dataSelecionada),
    [bloqueios, dataSelecionada],
  );

  useEffect(() => {
    if (quantidadeBloqueada > quantidadeTotal) {
      setQuantidadeBloqueada(quantidadeTotal || 1);
    }
  }, [quantidadeBloqueada, quantidadeTotal]);

  useEffect(() => {
    if (bloquearDiaInteiro) {
      setHoraInicio("00:00");
      setHoraFim("23:59");
      return;
    }

    if (horaInicio === "00:00" && horaFim === "23:59") {
      setHoraInicio("08:00");
      setHoraFim("09:00");
    }
  }, [bloquearDiaInteiro, horaInicio, horaFim]);

  function mudarMes(offset) {
    setMesAtual((prev) => new Date(prev.getFullYear(), prev.getMonth() + offset, 1));
  }

  async function handleSalvarBloqueio() {
    if (!quadraSelecionadaId) {
      setErro("Selecione uma quadra.");
      return;
    }
    if (!dataSelecionada) {
      setErro("Selecione uma data no calendário.");
      return;
    }
    if (!bloquearDiaInteiro && (!horaInicio || !horaFim)) {
      setErro("Selecione hora inicial e hora final.");
      return;
    }
    if (!bloquearDiaInteiro && horaFim <= horaInicio) {
      setErro("A hora final deve ser maior que a hora inicial.");
      return;
    }

    try {
      setSalvando(true);
      setErro("");
      setMensagem("");

      await criarBloqueiosLote({
        quadraId: quadraSelecionadaId,
        data: dataSelecionada,
        horaInicio: bloquearDiaInteiro ? "00:00" : horaInicio,
        horaFim: bloquearDiaInteiro ? "23:59" : horaFim,
        quantidadeBloqueada,
        motivo: motivo.trim() || null,
      });

      setMensagem("Bloqueio salvo com sucesso.");
      setMotivo("");
      setBloquearDiaInteiro(false);
      setHoraInicio("08:00");
      setHoraFim("09:00");
      await carregarBloqueios();
      window.setTimeout(() => setMensagem(""), 3000);
    } catch (err) {
      console.error("[GESTOR/BLOQUEIOS] Erro ao salvar bloqueio:", err);
      setErro(err?.response?.data?.error || "Erro ao salvar bloqueio.");
    } finally {
      setSalvando(false);
    }
  }

  async function handleExcluirBloqueio(id) {
    if (!id) return;
    try {
      setRemovendoId(id);
      setErro("");
      setMensagem("");
      await excluirBloqueio(id);
      setMensagem("Bloqueio removido com sucesso.");
      await carregarBloqueios();
      window.setTimeout(() => setMensagem(""), 3000);
    } catch (err) {
      console.error("[GESTOR/BLOQUEIOS] Erro ao remover bloqueio:", err);
      setErro(err?.response?.data?.error || "Erro ao remover bloqueio.");
    } finally {
      setRemovendoId("");
    }
  }

  return (
    <div className="vtp-page-shell">
      <div className="vtp-page-header">
        <div>
          <h1 className="vtp-page-title">Bloqueios de Horário</h1>
          <p className="vtp-page-subtitle">
            Bloqueie datas e horários pelo calendário, com controle de quantas quadras iguais ficarão indisponíveis.
          </p>
        </div>
      </div>

      {erro ? <ErrorMessage message={erro} /> : null}
      {mensagem ? (
        <div className="vtp-inline-success" style={{ marginBottom: 16 }}>
          {mensagem}
        </div>
      ) : null}

      <div className="vtp-card" style={{ marginBottom: 16 }}>
        <div className="vtp-form-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
          <div>
            <label className="vtp-label">Quadra</label>
            <select
              className="vtp-select"
              value={quadraSelecionadaId}
              onChange={(e) => setQuadraSelecionadaId(e.target.value)}
            >
              <option value="">Selecione</option>
              {quadras.map((quadra) => (
                <option key={quadra.id} value={quadra.id}>
                  {mapQuadraNome(quadra)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="vtp-label">Quantidade total desta quadra</label>
            <div className="vtp-readonly-box">
              {quantidadeTotal}
            </div>
          </div>

          <div>
            <label className="vtp-label">Quantidade a bloquear</label>
            <select
              className="vtp-select"
              value={quantidadeBloqueada}
              onChange={(e) => setQuantidadeBloqueada(Number(e.target.value))}
            >
              {Array.from({ length: Math.max(quantidadeTotal, 1) }, (_, index) => index + 1).map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(320px, 1.1fr) minmax(340px, 1fr)", gap: 20 }}>
        <section className="vtp-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <button type="button" className="vtp-button vtp-button--ghost" onClick={() => mudarMes(-1)}>
              ←
            </button>
            <strong>
              {NOMES_MESES[mesAtual.getMonth()]} / {mesAtual.getFullYear()}
            </strong>
            <button type="button" className="vtp-button vtp-button--ghost" onClick={() => mudarMes(1)}>
              →
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 8, marginBottom: 8 }}>
            {DIAS_SEMANA.map((dia) => (
              <div key={dia} style={{ textAlign: "center", fontSize: 12, opacity: 0.72, fontWeight: 600 }}>
                {dia}
              </div>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 8 }}>
            {calendarDays.map((item, index) => {
              if (!item) {
                return <div key={`empty-${index}`} style={{ minHeight: 72 }} />;
              }

              const selected = item.iso === dataSelecionada;
              return (
                <button
                  key={item.iso}
                  type="button"
                  onClick={() => setDataSelecionada(item.iso)}
                  style={{
                    minHeight: 78,
                    borderRadius: 14,
                    border: selected ? "2px solid #111827" : "1px solid #e5e7eb",
                    background: selected ? "#f3f4f6" : "#fff",
                    padding: 10,
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>{item.day}</div>
                  {item.hasBlocks ? (
                    <div style={{ fontSize: 12, lineHeight: 1.35 }}>
                      <div>{item.items.length} bloqueio(s)</div>
                      <div>{item.blockedCount} quadra(s)</div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, opacity: 0.65 }}>Livre</div>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <section className="vtp-card">
          <h2 className="vtp-section-title" style={{ marginBottom: 8 }}>
            Bloquear data {formatDateBR(dataSelecionada)}
          </h2>
          <p style={{ marginTop: 0, marginBottom: 16, opacity: 0.78 }}>
            Selecione a faixa de horário e quantas quadras iguais ficarão indisponíveis.
          </p>

          <label style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 16 }}>
            <input
              type="checkbox"
              checked={bloquearDiaInteiro}
              onChange={(e) => setBloquearDiaInteiro(e.target.checked)}
            />
            Bloquear o dia inteiro
          </label>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 16, marginBottom: 16 }}>
            <div>
              <label className="vtp-label">Hora inicial</label>
              <select
                className="vtp-select"
                value={horaInicio}
                disabled={bloquearDiaInteiro}
                onChange={(e) => {
                  const value = e.target.value;
                  setHoraInicio(value);
                  const options = endHourOptions(value);
                  if (!options.find((item) => item.value === horaFim)) {
                    setHoraFim(options[0]?.value || "23:00");
                  }
                }}
              >
                {buildHours().slice(0, 23).map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="vtp-label">Hora final</label>
              <select
                className="vtp-select"
                value={horaFim}
                disabled={bloquearDiaInteiro}
                onChange={(e) => setHoraFim(e.target.value)}
              >
                {endHourOptions(horaInicio).map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
                <option value="23:59">23:59</option>
              </select>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label className="vtp-label">Motivo</label>
            <input
              className="vtp-input"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: manutenção, evento, chuva, uso interno"
            />
          </div>

          <button
            type="button"
            className="vtp-button vtp-button--primary"
            onClick={handleSalvarBloqueio}
            disabled={salvando || !quadraSelecionadaId}
          >
            {salvando ? "Salvando..." : "Salvar bloqueio"}
          </button>

          <hr style={{ margin: "24px 0", border: 0, borderTop: "1px solid #e5e7eb" }} />

          <h3 style={{ marginTop: 0 }}>Bloqueios do dia selecionado</h3>

          {bloqueiosDoDia.length === 0 ? (
            <p style={{ opacity: 0.68 }}>Nenhum bloqueio cadastrado nesta data.</p>
          ) : (
            <div style={{ display: "grid", gap: 12 }}>
              {bloqueiosDoDia.map((item) => (
                <div
                  key={item.id}
                  style={{
                    border: "1px solid #e5e7eb",
                    borderRadius: 14,
                    padding: 14,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, marginBottom: 6 }}>
                      {formatHour(item.hora_inicio)} até {formatHour(item.hora_fim)}
                    </div>
                    <div style={{ fontSize: 14, marginBottom: 4 }}>
                      Quantidade bloqueada: {Number(item.quantidade_bloqueada || item.quantidadeBloqueada || 1)}
                    </div>
                    <div style={{ fontSize: 14, opacity: 0.78 }}>
                      Motivo: {item.motivo || "—"}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="vtp-button vtp-button--danger"
                    disabled={removendoId === item.id}
                    onClick={() => handleExcluirBloqueio(item.id)}
                  >
                    {removendoId === item.id ? "Removendo..." : "Remover"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {carregando ? <p style={{ marginTop: 16 }}>Carregando...</p> : null}
    </div>
  );
}
