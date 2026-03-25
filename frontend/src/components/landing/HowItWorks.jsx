import React from "react";
import { MessageCircle, LayoutDashboard, Zap } from "lucide-react";
import celularImage from "../../assets/CELULAR (2).png";
import painelImage from "../../assets/Design sem nome (6).png";
import { scrollToSectionById } from "../../utils/scroll";
import styles from "./HowItWorks.module.css";

const HowItWorks = () => {
  const steps = [
    {
      id: "whatsapp-quadra",
      number: "01",
      icon: MessageCircle,
      title: "WhatsApp da quadra",
      description:
        "O cliente agenda direto com o WhatsApp da sua quadra, sem baixar nada.",
      image: celularImage,
      color: "#f5c800",
    },
    {
      id: "painel-gestao",
      number: "02",
      icon: LayoutDashboard,
      title: "Painel de gestão",
      description:
        "Você controla tudo em um painel: agenda por quadra, dados do cliente, histórico e status de pagamento.",
      image: painelImage,
      color: "#37648c",
    },
    {
      id: "automacao-atendimento",
      number: "03",
      icon: Zap,
      title: "Automação de atendimento",
      description:
        "O VaiTerPlay automatiza respostas rápidas e organiza o atendimento para sua equipe ganhar tempo e consistência.",
      image: "https://images.unsplash.com/photo-1631490238089-dd6f432133be",
      color: "#ff8219",
    },
  ];

  return (
    <section id="como-funciona" className={styles.section}>
      <div className={styles.container}>
        <div className={styles.intro}>
          <h2 className={styles.heading}>
            Um fluxo simples:{" "}
            <span className={styles.accentWhatsapp}>WhatsApp</span> →{" "}
            <span className={styles.accentSistema}>Sistema</span> →{" "}
            <span className={styles.accentOperacao}>Operação redonda</span>
          </h2>
        </div>

        <div className={styles.stepsList}>
          {steps.map((step) => {
            const Icon = step.icon;
            const isEven = parseInt(step.number, 10) % 2 === 1;

            return (
              <div
                key={step.id}
                className={`${styles.stepGrid}${isEven ? '' : ` ${styles.stepGridReverse}`}`}
              >
                <div className={styles.stepBody}>
                  <div className={styles.stepNumberWrap}>
                    <span
                      className={styles.stepNumber}
                      style={{ color: step.color }}
                    >
                      {step.number}
                    </span>
                  </div>

                  <div className={styles.stepTitleRow}>
                    <div
                      className={styles.stepIconBox}
                      style={{ backgroundColor: `${step.color}15` }}
                    >
                      <Icon
                        className={styles.stepIcon}
                        style={{ color: step.color }}
                      />
                    </div>
                    <h3 className={styles.stepTitle}>{step.title}</h3>
                  </div>

                  <p className={styles.stepDescription}>{step.description}</p>
                </div>

                <div className={styles.stepMedia}>
                  <div className={styles.stepImageFrame}>
                    <img
                      src={step.image}
                      alt={`${step.title} - ${step.description} - VaiTerPlay sistema de agendamento`}
                      loading="lazy"
                      className={styles.stepImage}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* CTA Section */}
        <div className={styles.cta}>
          <p className={styles.ctaLead}>
            Pronto para simplificar a gestão da sua quadra?
          </p>
          <button
            type="button"
            className={styles.ctaButton}
            onClick={() => scrollToSectionById("contato")}
          >
            Solicitar demonstração gratuita
          </button>
        </div>
      </div>
    </section>
  );
};

export default HowItWorks;
