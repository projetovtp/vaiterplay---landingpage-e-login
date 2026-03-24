export function statusLabelReserva(status) {
  const s = String(status || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

  if (["paid", "pago", "confirmado", "confirmada", "concluido", "concluida"].includes(s)) {
    return "Paga";
  }

  if (["pending", "pendente", "aguardando", "aguardando_pagamento"].includes(s)) {
    return "Pendente";
  }

  if (["canceled", "cancelado", "cancelada"].includes(s)) {
    return "Cancelada";
  }

  if (["refunded", "estornado", "estornada"].includes(s)) {
    return "Estornada";
  }

  if (["expired", "expirado", "expirada"].includes(s)) {
    return "Expirada";
  }

  if (!s) return "—";
  return status;
}

export default {
  statusLabelReserva,
};