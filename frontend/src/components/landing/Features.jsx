import React from 'react';
import { 
  MessageCircle, 
  Calendar, 
  Users, 
  DollarSign, 
  Zap, 
  Grid3x3,
  Eye,
  FileText,
  LayoutDashboard
} from 'lucide-react';
import { Button } from '../ui/button';

const Features = () => {
  const features = [
    {
      icon: MessageCircle,
      title: 'Agendamento pelo WhatsApp',
      description: 'Com o próprio número da quadra',
      color: '#ff8219'
    },
    {
      icon: LayoutDashboard,
      title: 'Gestão total dos agendamentos',
      description: 'Em um painel fácil de usar',
      color: '#37648c'
    },
    {
      icon: Grid3x3,
      title: 'Organização por quadra',
      description: 'Perfeito para arenas e centros esportivos',
      color: '#f5c800'
    },
    {
      icon: Users,
      title: 'Controle de clientes',
      description: 'Nome, telefone e histórico',
      color: '#ff8219'
    },
    {
      icon: DollarSign,
      title: 'Controle de pagamentos',
      description: 'Online ou na quadra — você escolhe',
      color: '#37648c'
    },
    {
      icon: Zap,
      title: 'Atendimento automatizado',
      description: 'O cliente agenda a quadra direto, sem precisar falar com atendente',
      color: '#f5c800'
    },
    {
      icon: Eye,
      title: 'Visão completa da operação',
      description: 'Tudo o que você precisa acompanhar no dia a dia',
      color: '#ff8219'
    },
    {
      icon: FileText,
      title: 'Gestão sem planilhas',
      description: 'Mais agilidade e menos retrabalho',
      color: '#37648c'
    }
  ];

  return (
    <section id="funcionalidades" className="py-20 bg-white">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16 max-w-3xl mx-auto">
          <h2 className="text-4xl lg:text-5xl font-bold text-gray-900 mb-6">
            Tudo que sua quadra precisa —{' '}
            <span className="text-[#ff8219]">sem excesso</span>, sem complicação
          </h2>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-7xl mx-auto">
          {features.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <div 
                key={index}
                className="group relative bg-gradient-to-br from-gray-50 to-white p-6 rounded-2xl border-2 border-gray-100 hover:border-gray-200 transition-all duration-300 hover:shadow-xl hover:-translate-y-2"
              >
                <div 
                  className="inline-flex p-3 rounded-xl mb-4 transition-transform duration-300 group-hover:scale-110"
                  style={{ backgroundColor: `${feature.color}15` }}
                >
                  <Icon className="w-7 h-7" style={{ color: feature.color }} />
                </div>
                
                <h3 className="text-lg font-bold text-gray-900 mb-2 leading-snug">
                  {feature.title}
                </h3>
                
                <p className="text-sm text-gray-600">
                  {feature.description}
                </p>

                {/* Decorative element */}
                <div 
                  className="absolute bottom-0 right-0 w-20 h-20 rounded-tl-full opacity-0 group-hover:opacity-10 transition-opacity duration-300"
                  style={{ backgroundColor: feature.color }}
                ></div>
              </div>
            );
          })}
        </div>

        {/* CTA Button */}
        <div className="text-center mt-12">
          <Button 
            size="lg"
            variant="outline"
            className="border-2 border-[#ff8219] text-[#ff8219] hover:bg-[#ff8219] hover:text-white font-semibold px-4 sm:px-10 py-4 sm:py-6 text-base sm:text-lg rounded-xl transition-all duration-300 hover:scale-105 w-full sm:w-auto"
            onClick={() => document.getElementById('contato')?.scrollIntoView({ behavior: 'smooth' })}
          >
            Ver o VaiTerPlay em ação
          </Button>
        </div>
      </div>
    </section>
  );
};

export default Features;
