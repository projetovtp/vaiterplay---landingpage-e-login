/**
 * Rola a viewport até o elemento com o id informado (scroll suave).
 * @param {string} id - id do elemento alvo (sem #)
 */
export function scrollToSectionById(id) {
  const element = document.getElementById(id);
  if (element) {
    element.scrollIntoView({ behavior: 'smooth' });
  }
}
