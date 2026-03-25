import React from "react";
import { Badge } from "../ui/badge";
import { CheckCircle } from "lucide-react";
import { scrollToSectionById } from "../../utils/scroll";
import styles from "./TargetAudience.module.css";

const TargetAudience = () => {
  const audiences = [
    "Beach Tennis",
    "Tênis",
    "Futebol Society",
    "Futsal",
    "Vôlei",
    "Basquete",
    "Padel",
    "Squash",
    "Badminton",
    "Pickleball",
    "Handebol",
    "Hóquei",
    "Rugby",
    "Baseball",
  ];

  return (
    <section className={styles.section}>
      <div className={styles.container}>
        <div className={styles.inner}>
          <div className={styles.header}>
            <h2 className={styles.title}>
              Feito para a realidade das{" "}
              <span className={styles.titleAccent}>quadras brasileiras</span>
            </h2>
            <p className={styles.subtitle}>
              Desenvolvido especialmente para arenas de beach tennis, quadras
              poliesportivas, centros esportivos, clubes e complexos esportivos.
              O VaiTerPlay nasce com foco em simplificar a gestão sem complicar
              a operação.
            </p>
          </div>

          {/* Image Grid */}
          <div className={styles.imageGrid}>
            <div className={styles.card}>
              <img
                src="https://aramis-wp.s3.us-west-2.amazonaws.com/2022/11/sp.jpg"
                alt="Complexo esportivo com múltiplas quadras - VaiTerPlay para arenas e complexos"
                loading="lazy"
                className={styles.cardImage}
              />
              <div className={styles.cardOverlay} aria-hidden />
              <div className={styles.cardCaption}>
                <p className={styles.cardTitle}>Arenas e Complexos</p>
              </div>
            </div>

            <div className={styles.card}>
              <img
                src="https://portalmenina.com.br/wp-content/uploads/2024/09/WhatsApp-Image-2024-09-11-at-11.24.06-1160x870.jpeg"
                alt="Centro de treinamento esportivo - VaiTerPlay para gestão de centros de treinamento"
                loading="lazy"
                className={styles.cardImage}
              />
              <div className={styles.cardOverlay} aria-hidden />
              <div className={styles.cardCaption}>
                <p className={styles.cardTitle}>Centros de treinamento</p>
              </div>
            </div>
          </div>

          {/* Tags */}
          <div className={styles.tagsRow}>
            {audiences.map((audience) => (
              <Badge key={audience.title} className={styles.audienceBadge}>
                {audience}
              </Badge>
            ))}
          </div>

          {/* CTA Section */}
          <div className={styles.ctaWrap}>
            <div className={styles.ctaCard}>
              <div className={styles.ctaHeadingRow}>
                <CheckCircle className={styles.ctaIcon} aria-hidden />
                <h3 className={styles.ctaTitle}>
                  Sua quadra se encaixa perfeitamente
                </h3>
              </div>
              <p className={styles.ctaText}>
                Independente do tipo ou tamanho, o VaiTerPlay foi feito para
                facilitar sua gestão
              </p>
              <button
                type="button"
                className={styles.ctaButton}
                onClick={() => scrollToSectionById("contato")}
              >
                Agendar demonstração personalizada
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default TargetAudience;
