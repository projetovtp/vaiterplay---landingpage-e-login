import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Loader2, Send } from "lucide-react";
import styles from "./ContactForm.module.css";
import { useContactForm } from "../../hooks/useContactForm";

const ContactForm = () => {
  const { formData, isSubmitting, handleChange, handleSubmit } = useContactForm();

  return (
    <section id="contato" className={styles.section}>
      {/* Background Pattern */}
      <div className={styles.patternOverlay}>
        <div className={styles.patternSvg} />
      </div>

      <div className={styles.container}>
        <div className={styles.contentMax}>
          <div className={styles.header}>
            <h2 className={styles.title}>
              Quer ver o VaiTerPlay funcionando na{" "}
              <span className={styles.titleAccent}>sua quadra</span>?
            </h2>
            <p className={styles.lead}>
              Deixe seus dados e a gente te chama no WhatsApp para apresentar o
              sistema, tirar dúvidas e te mostrar como o VaiTerPlay melhora a
              operação no dia a dia.
            </p>
          </div>

          <div className={styles.card}>
            <form onSubmit={handleSubmit} className={styles.form}>
              <div className={styles.grid}>
                <div className={styles.field}>
                  <Label htmlFor="nome" className={styles.label}>
                    Nome *
                  </Label>
                  <Input
                    id="nome"
                    name="nome"
                    type="text"
                    value={formData.nome}
                    onChange={handleChange}
                    placeholder="Digite seu nome"
                    className={styles.input}
                    required
                  />
                </div>

                <div className={styles.field}>
                  <Label htmlFor="whatsapp" className={styles.label}>
                    WhatsApp *
                  </Label>
                  <Input
                    id="whatsapp"
                    name="whatsapp"
                    type="tel"
                    value={formData.whatsapp}
                    onChange={handleChange}
                    placeholder="Digite seu WhatsApp"
                    className={styles.input}
                    required
                  />
                </div>

                <div className={styles.field}>
                  <Label htmlFor="nomeQuadra" className={styles.label}>
                    Nome da quadra *
                  </Label>
                  <Input
                    id="nomeQuadra"
                    name="nomeQuadra"
                    type="text"
                    value={formData.nomeQuadra}
                    onChange={handleChange}
                    placeholder="Digite o nome da quadra"
                    className={styles.input}
                    required
                  />
                </div>

                <div className={styles.field}>
                  <Label htmlFor="cidade" className={styles.label}>
                    Cidade *
                  </Label>
                  <Input
                    id="cidade"
                    name="cidade"
                    type="text"
                    value={formData.cidade}
                    onChange={handleChange}
                    placeholder="Digite sua cidade"
                    className={styles.input}
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className={styles.submitButton}
              >
                {isSubmitting ? (
                  <>
                    <Loader2
                      className={`${styles.submitIcon} ${styles.submitIconSpin}`}
                    />
                    Enviando...
                  </>
                ) : (
                  <>
                    <Send className={styles.submitIcon} />
                    Quero ser contatado
                  </>
                )}
              </button>

              <p className={styles.formNote}>Resposta rápida. Sem spam.</p>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ContactForm;
