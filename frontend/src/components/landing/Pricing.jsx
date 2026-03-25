import React from "react";
import { Check, DollarSign, ArrowRight } from "lucide-react";
import { scrollToSectionById } from "../../utils/scroll";
import styles from "./Pricing.module.css";

const Pricing = () => {
  return (
    <section id="preco" className={styles.section}>
      <div className={styles.container}>
        <div className={styles.intro}>
          <h2 className={styles.title}>
            Cobrança <span className={styles.titleAccentJusta}>justa</span>,{" "}
            <span className={styles.titleAccentPrevisivel}>previsível</span> e{" "}
            <span className={styles.titleAccentProporcional}>proporcional</span>{" "}
            ao uso
          </h2>
          <p className={styles.subtitle}>
            O modelo do VaiTerPlay foi pensado para você pagar pelo resultado
            gerado, com cobrança simples e transparente.
          </p>
        </div>

        <div className={styles.calloutWrap}>
          <div className={styles.calloutCard}>
            <div className={styles.calloutRow}>
              <div className={styles.calloutIconWrap}>
                <DollarSign className={styles.calloutIcon} />
              </div>
              <div>
                <h3 className={styles.calloutTitle}>Modelo simples e direto</h3>
                <p className={styles.calloutBody}>
                  Hoje o VaiTerPlay trabalha com{" "}
                  <strong>
                    cobrança percentual sobre reservas com pagamento online
                  </strong>
                  , trazendo automação, confirmação mais rápida e menos trabalho
                  manual para a equipe.
                </p>
              </div>
            </div>
          </div>

          <div className={styles.planWrap}>
            <div className={styles.planCard}>
              <div className={styles.planHeader}>
                <div className={styles.planIconWrap}>
                  <DollarSign className={styles.planIcon} />
                </div>
                <h3 className={styles.planTitle}>
                  Reservas com Pagamento Online
                </h3>
                <p className={styles.planSubtitle}>
                  Cliente paga no momento da reserva
                </p>
              </div>

              <div className={styles.priceBlock}>
                <div className={styles.priceRow}>
                  <span className={styles.priceValue}>5%</span>
                  <span className={styles.priceLabel}>
                    sobre o valor da reserva
                  </span>
                </div>
              </div>

              <ul className={styles.featureList}>
                {[
                  "Agendamento automatizado",
                  "Confirmação automática de pagamento",
                  "Pagamento online integrado",
                  "Reduz trabalho da equipe",
                  "Diminui faltas e aumenta ocupação",
                ].map((item, index) => (
                  <li key={index} className={styles.featureItem}>
                    <Check className={styles.featureCheck} aria-hidden />
                    <span className={styles.featureText}>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className={styles.trustWrap}>
            <div className={styles.trustBadge}>
              <Check className={styles.trustIcon} aria-hidden />
              <span className={styles.trustText}>
                Transparente, simples de entender e fácil de controlar
              </span>
            </div>
          </div>

          <div className={styles.ctaSection}>
            <h3 className={styles.ctaTitle}>
              Modelo de cobrança justo para o seu negócio
            </h3>
            <p className={styles.ctaDescription}>
              Fale com a nossa equipe e entenda como aplicar o VaiTerPlay na sua
              operação.
            </p>
            <button
              type="button"
              className={styles.ctaButton}
              onClick={() => scrollToSectionById("contato")}
            >
              Solicitar proposta personalizada
              <ArrowRight className={styles.ctaButtonIcon} aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Pricing;
