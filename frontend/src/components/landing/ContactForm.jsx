import React, { useState } from 'react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { useToast } from '../../hooks/use-toast';
import { mockFormSubmit } from '../../mock/landingMock';
import { Loader2, Send } from 'lucide-react';

const ContactForm = () => {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    nome: '',
    whatsapp: '',
    nomeQuadra: '',
    cidade: ''
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    // Validation
    if (!formData.nome || !formData.whatsapp || !formData.nomeQuadra || !formData.cidade) {
      toast({
        title: "Campos obrigatórios",
        description: "Por favor, preencha todos os campos.",
        variant: "destructive"
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await mockFormSubmit(formData);
      
      toast({
        title: "Sucesso! 🎉",
        description: response.message,
      });

      // Reset form
      setFormData({
        nome: '',
        whatsapp: '',
        nomeQuadra: '',
        cidade: ''
      });
    } catch (error) {
      toast({
        title: "Erro",
        description: "Algo deu errado. Tente novamente.",
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section id="contato" className="py-20 bg-gradient-to-br from-[#37648c] to-[#2d5070] text-white relative overflow-hidden">
      {/* Background Pattern */}
      <div className="absolute inset-0 opacity-5">
        <div className="absolute inset-0" style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
        }}></div>
      </div>

      <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-4xl lg:text-5xl font-bold mb-6">
              Quer ver o VaiTerPlay funcionando na{' '}
              <span className="text-[#f5c800]">sua quadra</span>?
            </h2>
            <p className="text-xl text-white/90">
              Deixe seus dados e a gente te chama no WhatsApp para apresentar o sistema, tirar dúvidas e te mostrar como o VaiTerPlay melhora a operação no dia a dia.
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-md p-8 md:p-12 rounded-3xl border border-white/20 shadow-2xl">
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <Label htmlFor="nome" className="text-white text-base">
                    Nome *
                  </Label>
                  <Input
                    id="nome"
                    name="nome"
                    type="text"
                    value={formData.nome}
                    onChange={handleChange}
                    placeholder="Digite seu nome"
                    className="bg-white/20 border-white/30 text-white placeholder:text-white/60 focus:border-[#f5c800] focus:ring-[#f5c800] h-12"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="whatsapp" className="text-white text-base">
                    WhatsApp *
                  </Label>
                  <Input
                    id="whatsapp"
                    name="whatsapp"
                    type="tel"
                    value={formData.whatsapp}
                    onChange={handleChange}
                    placeholder="Digite seu WhatsApp"
                    className="bg-white/20 border-white/30 text-white placeholder:text-white/60 focus:border-[#f5c800] focus:ring-[#f5c800] h-12"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="nomeQuadra" className="text-white text-base">
                    Nome da quadra *
                  </Label>
                  <Input
                    id="nomeQuadra"
                    name="nomeQuadra"
                    type="text"
                    value={formData.nomeQuadra}
                    onChange={handleChange}
                    placeholder="Digite o nome da quadra"
                    className="bg-white/20 border-white/30 text-white placeholder:text-white/60 focus:border-[#f5c800] focus:ring-[#f5c800] h-12"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="cidade" className="text-white text-base">
                    Cidade *
                  </Label>
                  <Input
                    id="cidade"
                    name="cidade"
                    type="text"
                    value={formData.cidade}
                    onChange={handleChange}
                    placeholder="Digite sua cidade"
                    className="bg-white/20 border-white/30 text-white placeholder:text-white/60 focus:border-[#f5c800] focus:ring-[#f5c800] h-12"
                    required
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-[#ff8219] hover:bg-[#e67415] text-white font-semibold text-lg py-6 rounded-xl transition-all duration-300 hover:scale-105 hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                    Enviando...
                  </>
                ) : (
                  <>
                    <Send className="w-5 h-5 mr-2" />
                    Quero ser contatado
                  </>
                )}
              </Button>

              <p className="text-center text-white/70 text-sm">
                Resposta rápida. Sem spam.
              </p>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ContactForm;
