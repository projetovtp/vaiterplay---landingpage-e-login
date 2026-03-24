import React from "react";
import { Check, DollarSign, ArrowRight } from "lucide-react";
import { Button } from "../ui/button";

const Pricing = () => {
  return (
    <section id="preco" className="py-20 bg-white">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16 max-w-3xl mx-auto">
          <h2 className="text-4xl lg:text-5xl font-bold text-gray-900 mb-6">
            Cobrança{" "}
            <span className="text-[#f5c800]">justa</span>,{" "}
            <span className="text-[#37648c]">previsível</span> e{" "}
            <span className="text-[#ff8219]">proporcional</span> ao uso
          </h2>
          <p className="text-xl text-gray-600">
            O modelo do VaiTerPlay foi pensado para você pagar pelo resultado
            gerado, com cobrança simples e transparente.
          </p>
        </div>

        <div className="max-w-4xl mx-auto">
          <div className="bg-gradient-to-r from-[#37648c]/10 via-[#f5c800]/10 to-[#ff8219]/10 border-2 border-[#ff8219]/20 rounded-2xl p-6 mb-10">
            <div className="flex items-start space-x-4">
              <div className="flex-shrink-0 p-3 bg-[#ff8219] rounded-xl">
                <DollarSign className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">
                  Modelo simples e direto
                </h3>
                <p className="text-gray-700 leading-relaxed">
                  Hoje o VaiTerPlay trabalha com <strong>cobrança percentual sobre
                  reservas com pagamento online</strong>, trazendo automação,
                  confirmação mais rápida e menos trabalho manual para a equipe.
                </p>
              </div>
            </div>
          </div>

          <div className="max-w-3xl mx-auto">
            <div className="group relative bg-gradient-to-br from-blue-50 to-white p-10 rounded-3xl border-2 border-blue-100 hover:border-[#37648c] transition-all duration-300 hover:shadow-2xl hover:-translate-y-2">
              <div className="mb-6">
                <div className="inline-flex p-4 bg-[#37648c]/10 rounded-2xl mb-4">
                  <DollarSign className="w-10 h-10 text-[#37648c]" />
                </div>
                <h3 className="text-2xl font-bold text-gray-900 mb-2">
                  Reservas com Pagamento Online
                </h3>
                <p className="text-gray-600">
                  Cliente paga no momento da reserva
                </p>
              </div>

              <div className="mb-6">
                <div className="flex items-baseline">
                  <span className="text-5xl font-bold text-[#37648c]">5%</span>
                  <span className="text-xl text-gray-600 ml-2">
                    sobre o valor da reserva
                  </span>
                </div>
              </div>

              <ul className="space-y-3">
                {[
                  "Agendamento automatizado",
                  "Confirmação automática de pagamento",
                  "Pagamento online integrado",
                  "Reduz trabalho da equipe",
                  "Diminui faltas e aumenta ocupação",
                ].map((item, index) => (
                  <li key={index} className="flex items-center space-x-3">
                    <Check className="w-5 h-5 text-[#37648c] flex-shrink-0" />
                    <span className="text-gray-700">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-12 text-center">
            <div className="inline-flex items-center space-x-2 px-6 py-3 bg-gray-50 rounded-full border border-gray-200">
              <Check className="w-5 h-5 text-green-600" />
              <span className="text-gray-700 font-medium">
                Transparente, simples de entender e fácil de controlar
              </span>
            </div>
          </div>

          <div className="mt-12 bg-gradient-to-r from-[#ff8219]/10 to-[#37648c]/10 rounded-2xl p-8 text-center border border-[#ff8219]/20">
            <h3 className="text-2xl font-bold text-gray-900 mb-3">
              Modelo de cobrança justo para o seu negócio
            </h3>
            <p className="text-gray-600 mb-6 text-lg">
              Fale com a nossa equipe e entenda como aplicar o VaiTerPlay na sua
              operação.
            </p>
            <Button
              size="lg"
              className="bg-[#ff8219] hover:bg-[#e67415] text-white font-semibold px-4 sm:px-10 py-4 sm:py-6 text-base sm:text-lg rounded-xl transition-all duration-300 hover:scale-105 hover:shadow-xl w-full sm:w-auto"
              onClick={() =>
                document.getElementById("contato")?.scrollIntoView({ behavior: "smooth" })
              }
            >
              Solicitar proposta personalizada
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Pricing;