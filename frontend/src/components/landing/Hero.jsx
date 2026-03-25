import React from "react";
import { Button } from "../ui/button";
import { MessageCircle, Play, CheckCircle } from "lucide-react";
import cestoBolinhaImage from "../../assets/cesto-bolinha.png";
import { scrollToSectionById } from "../../utils/scroll";
import styles from "./Hero.module.css";

const Hero = () => {
  return (
    <section className={styles.section}>
      {/* Background Pattern */}
      <div className={styles.bgPattern}>
        <div className={styles.bgPatternInner} />
      </div>

      <div className={styles.inner}>
        <div className={styles.grid}>
          {/* Left Content */}
          <div className={styles.left}>
            <div className={styles.badgeWrap}>
              <span className={styles.badge}>
                <Play className={styles.badgeIcon} />
                Sistema de Agendamento Inteligente
              </span>
            </div>

            <h1 className={styles.title}>
              Agende quadras pelo{" "}
              <span className={styles.accentYellow}>WhatsApp</span>,{" "}
              <span className={styles.accentBlue}>Sem planilhas</span>,{" "}
              <span className={styles.accentOrange}>Sem confusão</span>
            </h1>

            <p className={styles.lead}>
              O VaiTerPlay é o jeito mais simples de gerenciar reservas da sua
              quadra: automatiza agendamentos, organiza sua operação e melhora o
              atendimento direto pelo WhatsApp, tudo em um único sistema.
            </p>

            {/* Benefits Bullets */}
            <div className={styles.bullets}>
              {[
                "Reservas com o número oficial da quadra no WhatsApp",
                "Painel simples para agenda, clientes e pagamentos",
                "Cliente paga online ou presencial na quadra (flexibilidade total)",
                "Respostas automáticas para não perder clientes por falta de resposta",
              ].map((benefit, index) => (
                <div key={index} className={styles.bulletRow}>
                  <CheckCircle className={styles.bulletIcon} />
                  <p className={styles.bulletText}>{benefit}</p>
                </div>
              ))}
            </div>

            {/* CTAs */}
            <div className={styles.ctas}>
              <Button
                size="lg"
                className={styles.btnPrimary}
                onClick={() => scrollToSectionById("contato")}
              >
                Quero ver uma demonstração
              </Button>
              <Button
                size="lg"
                variant="outline"
                className={styles.btnOutline}
                asChild
              >
                <a
                  href="https://wa.me/5511999999999"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className={styles.btnWaIcon} />
                  Falar no WhatsApp
                </a>
              </Button>
            </div>

            <p className={styles.hint}>
              Sem aplicativo novo para o seu cliente. Integração simples.
            </p>
          </div>

          {/* Right Image */}
          <div className={styles.mediaCol}>
            <div className={styles.imageFrame}>
              <img
                src={cestoBolinhaImage}
                alt="Quadra de beach tennis - VaiTerPlay sistema de agendamento"
                loading="eager"
                className={styles.heroImage}
              />
              <div className={styles.imageOverlay} />
            </div>

            {/* Floating Card */}
            <div className={styles.floatingCard}>
              <div className={styles.floatingInner}>
                <div className={styles.floatingIconWrap}>
                  <MessageCircle className={styles.floatingIcon} />
                </div>
                <div>
                  <p className={styles.floatingStat}>100%</p>
                  <p className={styles.floatingLabel}>Via WhatsApp</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Hero;
