import {
  MessageCircle,
  Users,
  DollarSign,
  Zap,
  Grid3x3,
  Eye,
  FileText,
  LayoutDashboard,
} from "lucide-react";
import { scrollToSectionById } from "../../utils/scroll";
import styles from "./Features.module.css";

const Features = () => {
  const features = [
    {
      icon: MessageCircle,
      title: "Agendamento pelo WhatsApp",
      description: "Com o próprio número da quadra",
      color: "#ff8219",
    },
    {
      icon: LayoutDashboard,
      title: "Gestão total dos agendamentos",
      description: "Em um painel fácil de usar",
      color: "#37648c",
    },
    {
      icon: Grid3x3,
      title: "Organização por quadra",
      description: "Perfeito para arenas e centros esportivos",
      color: "#f5c800",
    },
    {
      icon: Users,
      title: "Controle de clientes",
      description: "Nome, telefone e histórico",
      color: "#ff8219",
    },
    {
      icon: DollarSign,
      title: "Controle de pagamentos",
      description: "Online ou na quadra — você escolhe",
      color: "#37648c",
    },
    {
      icon: Zap,
      title: "Atendimento automatizado",
      description:
        "O cliente agenda a quadra direto, sem precisar falar com atendente",
      color: "#f5c800",
    },
    {
      icon: Eye,
      title: "Visão completa da operação",
      description: "Tudo o que você precisa acompanhar no dia a dia",
      color: "#ff8219",
    },
    {
      icon: FileText,
      title: "Gestão sem planilhas",
      description: "Mais agilidade e menos retrabalho",
      color: "#37648c",
    },
  ];

  return (
    <section id="funcionalidades" className={styles.section}>
      <div className={styles.container}>
        <div className={styles.header}>
          <h2 className={styles.title}>
            Tudo que sua quadra precisa —{" "}
            <span className={styles.titleAccent}>sem excesso</span>, sem
            complicação
          </h2>
        </div>

        <div className={styles.grid}>
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <div key={feature.title} className={styles.card}>
                <div
                  className={styles.iconWrap}
                  style={{ backgroundColor: `${feature.color}15` }}
                >
                  <Icon
                    className={styles.icon}
                    style={{ color: feature.color }}
                  />
                </div>

                <h3 className={styles.cardTitle}>{feature.title}</h3>

                <p className={styles.cardDescription}>{feature.description}</p>

                <div
                  className={styles.cardDecor}
                  style={{ backgroundColor: feature.color }}
                />
              </div>
            );
          })}
        </div>

        {/* CTA Button */}
        <div className={styles.ctaWrap}>
          <button
            type="button"
            className={styles.ctaButton}
            onClick={() => scrollToSectionById("contato")}
          >
            Ver o VaiTerPlay em ação
          </button>
        </div>
      </div>
    </section>
  );
};

export default Features;
