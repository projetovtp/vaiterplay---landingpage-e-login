export function podeCancelar(reserva) {
  if (!reserva) return false;

  const status = String(reserva.status || "").toLowerCase();
  if (status === "canceled" || status === "cancelado") return false;

  const dataBase = reserva.data || reserva.dataReserva;
  const horaBase = reserva.hora || reserva.horaInicio || reserva.horario;

  if (!dataBase || !horaBase) return false;

  const [ano, mes, dia] = String(dataBase).slice(0, 10).split("-").map(Number);
  const [hora, minuto] = String(horaBase).slice(0, 5).split(":").map(Number);

  if (!ano || !mes || !dia || Number.isNaN(hora) || Number.isNaN(minuto)) {
    return false;
  }

  const inicioReserva = new Date(ano, mes - 1, dia, hora, minuto, 0, 0);
  const agora = new Date();

  const diferencaMs = inicioReserva.getTime() - agora.getTime();
  const limiteMs = 30 * 60 * 1000;

  return diferencaMs >= limiteMs;
}