import React from "react";
import { Clock, TrendingUp, Shield, Users, Star, BarChart } from "lucide-react";
import { scrollToSectionById } from "../../utils/scroll";
import styles from "./Benefits.module.css";

const Benefits = () => {
  const benefits = [
    {
      icon: Clock,
      title: "Redução do tempo de atendimento",
      description: "Automatize respostas e economize horas da sua equipe",
    },
    {
      icon: Shield,
      title: "Menos erros de agenda",
      description: "Sistema inteligente previne conflitos de horário",
    },
    {
      icon: TrendingUp,
      title: "Aumento da ocupação",
      description: "Não perca mais reservas por falta de resposta",
    },
    {
      icon: BarChart,
      title: "Organização financeira clara",
      description: "Controle pagamentos online e presenciais em um só lugar",
    },
    {
      icon: Star,
      title: "Experiência melhor para o cliente",
      description: "Atendimento rápido e profissional via WhatsApp",
    },
    {
      icon: Users,
      title: "Atendimento profissional",
      description: "mesmo sem equipe grande",
    },
  ];

  return (
    <section id="beneficios" className={styles.section}>
      {/* Background Pattern */}
      <div className={styles.patternLayer}>
        <div className={styles.patternSvg} aria-hidden />
      </div>

      <div className={styles.content}>
        <div className={styles.intro}>
          <h2 className={styles.title}>
            Mais ocupação, menos erro e atendimento profissional —{" "}
            <span className={styles.titleAccent}>mesmo com equipe pequena</span>
          </h2>
        </div>

        <div className={styles.benefitsGrid}>
          {benefits.map((benefit) => {
            const Icon = benefit.icon;
            return (
              <div key={benefit.title} className={styles.benefitCard}>
                <div className={styles.benefitRow}>
                  <div className={styles.benefitIconCol}>
                    <div className={styles.benefitIconBox}>
                      <Icon className={styles.benefitIcon} aria-hidden />
                    </div>
                  </div>
                  <div className={styles.benefitBody}>
                    <h3 className={styles.benefitTitle}>{benefit.title}</h3>
                    <p className={styles.benefitDescription}>
                      {benefit.description}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* CTA Section */}
        <div className={styles.ctaWrap}>
          <div className={styles.ctaBox}>
            <h3 className={styles.ctaTitle}>
              Transforme sua operação hoje mesmo
            </h3>
            <p className={styles.ctaText}>
              Junte-se aos gestores que já aumentaram sua ocupação e reduziram
              erros operacionais
            </p>
            <button
              type="button"
              className={styles.ctaButton}
              onClick={() => scrollToSectionById("contato")}
            >
              Começar agora - É grátis
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Benefits;
