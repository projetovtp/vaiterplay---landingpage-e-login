import { useEffect, useRef } from "react";

const FOCUSAVEIS = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export default function useFocusTrap(ativo, onEscape) {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!ativo || !containerRef.current) return undefined;

    const container = containerRef.current;
    const focoAnterior = document.activeElement;

    const obterElementos = () =>
      Array.from(container.querySelectorAll(FOCUSAVEIS)).filter((el) => {
        return !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true";
      });

    const elementos = obterElementos();
    const primeiro = elementos[0] || container;
    const ultimo = elementos[elementos.length - 1] || container;

    if (typeof primeiro.focus === "function") {
      primeiro.focus();
    }

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        if (typeof onEscape === "function") {
          onEscape();
        }
        return;
      }

      if (event.key !== "Tab") return;

      const focoAtual = document.activeElement;
      const atualizados = obterElementos();
      const primeiroAtual = atualizados[0] || container;
      const ultimoAtual = atualizados[atualizados.length - 1] || container;

      if (atualizados.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      if (event.shiftKey) {
        if (focoAtual === primeiroAtual || focoAtual === container) {
          event.preventDefault();
          ultimoAtual.focus();
        }
      } else if (focoAtual === ultimoAtual) {
        event.preventDefault();
        primeiroAtual.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (focoAnterior && typeof focoAnterior.focus === "function") {
        focoAnterior.focus();
      }
    };
  }, [ativo, onEscape]);

  return containerRef;
}