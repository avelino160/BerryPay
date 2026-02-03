import { useQuery } from "@tanstack/react-query";
import { useParams } from "wouter";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Star, Timer, CheckCircle2, Zap, ShieldCheck, Lock, CreditCard } from "lucide-react";
import { Product, Checkout, CheckoutConfig, CheckoutLanguage } from "@shared/schema";
import { getTranslations } from "@shared/translations";
import { useState, useEffect, useMemo } from "react";
import { SiPaypal } from "react-icons/si";
import PhoneInput from 'react-phone-input-2';
import 'react-phone-input-2/lib/style.css';

declare global {
  interface Window {
    paypal: any;
  }
}

const defaultConfig: CheckoutConfig = {
  timerMinutes: 10,
  timerText: "Oferta Especial por Tempo Limitado!",
  timerColor: "#dc2626",
  heroTitle: "Promoção por tempo limitado",
  heroBadgeText: "7 DIAS",
  heroImageUrl: "",
  benefitsList: [
    { icon: "zap", title: "ACESSO IMEDIATO", subtitle: "Seu produto disponível em instantes" },
    { icon: "shield", title: "PAGAMENTO SEGURO", subtitle: "Dados protegidos e criptografados" }
  ],
  privacyText: "Your information is 100% secure",
  safeText: "Safe purchase",
  deliveryText: "Delivery via E-mail",
  approvedText: "Approved content",
  testimonials: [],
  upsellProducts: [],
  orderBumpProducts: [],
  payButtonText: "Buy now",
  footerText: "BerryPay © 2026. Todos os direitos reservados.",
  primaryColor: "#22a559",
  backgroundColor: "#f9fafb",
  highlightColor: "#f3f4f6",
  textColor: "#111827",
  showChangeCountry: true,
  showTimer: false,
  showPhone: false,
  showCpf: false,
  showSurname: false,
  showCnpj: false,
  showAddress: false,
  checkoutLanguage: "pt",
};

export default function PublicCheckout() {
  const { slug } = useParams();
  const [sdkLoaded, setSdkLoaded] = useState(false);
  const [orderBumpSelected, setOrderBumpSelected] = useState<number[]>([]);
  const [isPaid, setIsPaid] = useState(false);

  const { data, isLoading, error } = useQuery<{ checkout: Checkout, product: Product }>({
    queryKey: [`/api/checkouts/public/${slug}`],
  });

  const { data: allProducts } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: settings } = useQuery<any>({
    queryKey: ["/api/settings"],
  });

  const config: CheckoutConfig = data?.checkout?.config || defaultConfig;
  const [timerSeconds, setTimerSeconds] = useState(config.timerMinutes * 60);

  const language: CheckoutLanguage = (config?.checkoutLanguage as CheckoutLanguage) || (settings?.checkoutLanguage as CheckoutLanguage) || "pt";
  const t = useMemo(() => getTranslations(language), [language]);

  useEffect(() => {
    setTimerSeconds(config.timerMinutes * 60);
  }, [config.timerMinutes]);

  useEffect(() => {
    if (timerSeconds <= 0) return;
    const interval = setInterval(() => {
      setTimerSeconds(s => s - 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [timerSeconds]);

  useEffect(() => {
    if (settings?.paypalClientId && !sdkLoaded) {
      const script = document.createElement("script");
      script.src = `https://www.paypal.com/sdk/js?client-id=${settings.paypalClientId}&components=buttons&currency=USD`;
      script.async = true;
      script.onload = () => setSdkLoaded(true);
      document.body.appendChild(script);
      return () => {
        const existingScript = document.querySelector(`script[src*="paypal.com/sdk/js"]`);
        if (existingScript) document.body.removeChild(existingScript);
      };
    }
  }, [settings, sdkLoaded]);

  const [formData, setFormData] = useState({
    email: "",
    confirmEmail: "",
    name: "",
    surname: "",
    cpf: "",
    cnpj: "",
    phone: "",
    zip: "",
    street: "",
    number: ""
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showErrors, setShowErrors] = useState(false);

  const validateForm = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.email) newErrors.email = t.requiredField;
    else if (!/\S+@\S+\.\S+/.test(formData.email)) newErrors.email = t.invalidEmail;
    
    if (!formData.confirmEmail) newErrors.confirmEmail = t.requiredField;
    else if (formData.email !== formData.confirmEmail) newErrors.confirmEmail = t.emailsDoNotMatch;

    if (!formData.name) newErrors.name = t.requiredField;
    
    if (config.showSurname && !formData.surname) newErrors.surname = t.requiredField;
    if (config.showCpf && !formData.cpf) newErrors.cpf = t.requiredField;
    if (config.showCnpj && !formData.cnpj) newErrors.cnpj = t.requiredField;
    if (config.showPhone && !formData.phone) newErrors.phone = t.requiredField;
    
    if (config.showAddress) {
      if (!formData.zip) newErrors.zip = t.requiredField;
      if (!formData.street) newErrors.street = t.requiredField;
      if (!formData.number) newErrors.number = t.requiredField;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  useEffect(() => {
    if (sdkLoaded && data && window.paypal) {
      const container = document.getElementById("paypal-button-container");
      if (container) container.innerHTML = '';
      
      window.paypal.Buttons({
        onClick: (data: any, actions: any) => {
          setShowErrors(true);
          if (!validateForm()) {
            return actions.reject();
          }
          return actions.resolve();
        },
        createOrder: () => {
          return fetch("/api/paypal/create-order", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              checkoutId: data.checkout.id,
              productId: data.product.id,
              customerData: formData
            }),
          })
            .then((res) => res.json())
            .then((order) => order.id);
        },
        onApprove: (approveData: any) => {
          return fetch(`/api/paypal/capture-order/${approveData.orderID}`, {
            method: "POST",
          })
            .then((res) => res.json())
            .then(() => {
              setIsPaid(true);
            });
        }
      }).render("#paypal-button-container");
    }
  }, [sdkLoaded, data, formData, showErrors]);

  const formatTime = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: config.backgroundColor }}>
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: config.primaryColor }} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4" style={{ backgroundColor: config.backgroundColor, color: config.textColor }}>
        <h1 className="text-2xl font-bold mb-2">{t.invalidLink}</h1>
        <p style={{ color: `${config.textColor}99` }}>{t.invalidLinkDescription}</p>
      </div>
    );
  }

  const { product, checkout } = data;
  const upsellProducts = allProducts?.filter(p => config.upsellProducts.includes(p.id)) || [];
  const orderBumpProductsData = allProducts?.filter(p => config.orderBumpProducts.includes(p.id)) || [];
  const testimonials = config.testimonials || [];

  if (isPaid) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center" style={{ backgroundColor: config.backgroundColor, color: config.textColor }}>
        <div className="max-w-2xl w-full bg-white rounded-2xl p-10 shadow-xl border border-gray-100">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-green-500" />
          </div>
          <h1 className="text-3xl font-bold mb-4">{t.paymentConfirmed}</h1>
          <p className="text-lg opacity-80 mb-8">{t.paymentConfirmedDescription}</p>
          
          {upsellProducts.length > 0 && (
            <div className="mt-8 pt-8 border-t border-gray-100 text-left">
              <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
                <Zap className="w-6 h-6 text-yellow-500 fill-yellow-500" />
                {t.exclusiveOffer}
              </h2>
              <div className="grid grid-cols-1 gap-4">
                {upsellProducts.map(p => (
                  <div key={p.id} className="flex gap-4 p-4 rounded-xl border-2 border-dashed border-gray-200 hover:border-primary/50 transition-colors group">
                    {p.imageUrl ? (
                      <img src={p.imageUrl} alt="" className="w-24 h-24 object-cover rounded-lg" />
                    ) : (
                      <div className="w-24 h-24 rounded-lg bg-gray-100 flex items-center justify-center font-bold text-xl text-gray-400">
                        {p.name.charAt(0)}
                      </div>
                    )}
                    <div className="flex-1 flex flex-col justify-between">
                      <div>
                        <h3 className="font-bold text-lg group-hover:text-primary transition-colors">{p.name}</h3>
                        <p className="text-sm opacity-70 line-clamp-2">{p.description}</p>
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-xl font-bold text-primary">{(p.price/100).toFixed(2).replace('.', ',')} US$</span>
                        <Button size="sm" onClick={() => window.open(p.deliveryUrl || '#', '_blank')}>
                          {t.buyNow}
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          <Button 
            variant="outline" 
            className="mt-10"
            onClick={() => window.location.reload()}
          >
            {t.backToHome}
          </Button>
        </div>
      </div>
    );
  }

  const calculateTotal = () => {
    let total = product.price;
    orderBumpSelected.forEach(id => {
      const p = allProducts?.find(x => x.id === id);
      if (p) total += p.price;
    });
    return total;
  };

  return (
    <div className="min-h-screen font-sans" style={{ backgroundColor: config.backgroundColor, color: config.textColor }}>
      {config.showTimer && (
        <div 
          className="py-4 px-6 text-center text-white flex items-center justify-center gap-4 sm:gap-6 pt-[20px] pb-[20px]"
          style={{ backgroundColor: config.timerColor }}
          data-testid="timer-bar"
        >
          <span className="font-mono tabular-nums text-[24px] sm:text-[31px] font-extrabold bg-[transparent] text-justify leading-none" data-testid="timer-countdown">
            {formatTime(timerSeconds)}
          </span>
          <Timer className="w-10 h-10 sm:w-8 sm:h-8 animate-pulse shrink-0" />
          <span className="tracking-tight font-normal text-[12px] sm:text-[17px] leading-tight" data-testid="timer-text">{config.timerText}</span>
        </div>
      )}

      {config.heroImageUrl && (
        <div className="py-2 px-4" style={{ backgroundColor: config.backgroundColor }}>
          <div className="max-w-5xl mx-auto flex flex-col items-center justify-center">
            <img src={config.heroImageUrl} alt="" className="w-full max-w-2xl h-auto object-contain transition-opacity duration-300" />
          </div>
        </div>
      )}

      <div className={`max-w-5xl mx-auto px-4 py-6 ${testimonials.length > 0 ? 'grid grid-cols-1 lg:grid-cols-3 gap-6' : 'flex justify-center'}`}>
        <div className={testimonials.length > 0 ? 'lg:col-span-2 space-y-4' : 'max-w-2xl w-full space-y-4'}>
          <div className="rounded-lg border border-gray-200 overflow-hidden divide-y divide-gray-100" style={{ backgroundColor: config.highlightColor || '#ffffff' }}>
            <div className="p-4">
              <div className="flex items-center gap-4">
                {product.imageUrl ? (
                  <img src={product.imageUrl} alt={product.name} className="w-20 h-20 object-contain rounded-md shadow-sm" />
                ) : (
                  <div className="w-20 h-20 rounded-md flex items-center justify-center font-bold" style={{ backgroundColor: config.backgroundColor, color: config.textColor }}>
                    {product.name.charAt(0)}
                  </div>
                )}
                <div className="flex-1 space-y-1">
                  <h2 className="font-bold text-[17px]" style={{ color: config.textColor }} data-testid="product-name">{product.name}</h2>
                  <div className="text-lg font-bold" style={{ color: config.primaryColor }} data-testid="product-price">
                    {(product.price / 100).toFixed(2).replace('.', ',')} US$
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 space-y-4">
              <div className="space-y-1">
                <label className="block text-[11px] uppercase tracking-tight font-medium" style={{ color: config.textColor }}>{t.emailLabel}</label>
                <input 
                  type="email"
                  value={formData.email}
                  onChange={(e) => handleInputChange("email", e.target.value)}
                  placeholder={t.emailPlaceholder}
                  className={`w-full h-11 px-3 rounded-md border ${(showErrors && errors.email) ? 'border-red-500' : 'border-gray-300'} flex items-center text-sm focus:outline-none focus:ring-1 transition-all placeholder:text-gray-400`}
                  style={{ 
                    backgroundColor: config.backgroundColor, 
                    color: config.textColor,
                    // @ts-ignore
                    '--tw-ring-color': config.primaryColor,
                  } as React.CSSProperties}
                  data-testid="input-email"
                />
                {(showErrors && errors.email) && <span className="text-[10px] text-red-500">{errors.email}</span>}
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] uppercase tracking-tight font-medium" style={{ color: config.textColor }}>{t.confirmEmailLabel}</label>
                <input 
                  type="email"
                  value={formData.confirmEmail}
                  onChange={(e) => handleInputChange("confirmEmail", e.target.value)}
                  placeholder={t.confirmEmailPlaceholder}
                  className={`w-full h-11 px-3 rounded-md border ${(showErrors && errors.confirmEmail) ? 'border-red-500' : 'border-gray-300'} flex items-center text-sm focus:outline-none focus:ring-1 transition-all placeholder:text-gray-400`}
                  style={{ 
                    backgroundColor: config.backgroundColor, 
                    color: config.textColor,
                    // @ts-ignore
                    '--tw-ring-color': config.primaryColor,
                  } as React.CSSProperties}
                  data-testid="input-confirm-email"
                />
                {(showErrors && errors.confirmEmail) && <span className="text-[10px] text-red-500">{errors.confirmEmail}</span>}
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] uppercase tracking-tight font-medium" style={{ color: config.textColor }}>{config.showSurname ? t.nameLabel : t.fullNameLabel}</label>
                <input 
                  type="text"
                  value={formData.name}
                  onChange={(e) => handleInputChange("name", e.target.value)}
                  placeholder={config.showSurname ? t.namePlaceholder : t.fullNamePlaceholder}
                  className={`w-full h-11 px-3 rounded-md border ${(showErrors && errors.name) ? 'border-red-500' : 'border-gray-300'} flex items-center text-sm focus:outline-none focus:ring-1 transition-all placeholder:text-gray-400`}
                  style={{ 
                    backgroundColor: config.backgroundColor, 
                    color: config.textColor,
                    // @ts-ignore
                    '--tw-ring-color': config.primaryColor,
                  } as React.CSSProperties}
                  data-testid="input-name"
                />
                {(showErrors && errors.name) && <span className="text-[10px] text-red-500">{errors.name}</span>}
              </div>
              {config.showSurname && (
                <div className="space-y-1">
                  <label className="block text-[11px] uppercase tracking-tight font-medium" style={{ color: config.textColor }}>{t.surnameLabel}</label>
                  <input 
                    type="text"
                    value={formData.surname}
                    onChange={(e) => handleInputChange("surname", e.target.value)}
                    placeholder={t.surnamePlaceholder}
                    className={`w-full h-11 px-3 rounded-md border ${(showErrors && errors.surname) ? 'border-red-500' : 'border-gray-300'} flex items-center text-sm focus:outline-none focus:ring-1 transition-all placeholder:text-gray-400`}
                    style={{ 
                      backgroundColor: config.backgroundColor, 
                      color: config.textColor,
                      // @ts-ignore
                      '--tw-ring-color': config.primaryColor,
                    } as React.CSSProperties}
                    data-testid="input-surname"
                  />
                  {(showErrors && errors.surname) && <span className="text-[10px] text-red-500">{errors.surname}</span>}
                </div>
              )}
              {config.showCpf && (
                <div className="space-y-1">
                  <label className="block text-[11px] uppercase tracking-tight font-medium" style={{ color: config.textColor }}>{t.cpfLabel}</label>
                  <input 
                    type="text"
                    value={formData.cpf}
                    onChange={(e) => handleInputChange("cpf", e.target.value)}
                    placeholder={t.cpfPlaceholder}
                    className={`w-full h-11 px-3 rounded-md border ${(showErrors && errors.cpf) ? 'border-red-500' : 'border-gray-300'} flex items-center text-sm focus:outline-none focus:ring-1 transition-all placeholder:text-gray-400`}
                    style={{ 
                      backgroundColor: config.backgroundColor, 
                      color: config.textColor,
                      // @ts-ignore
                      '--tw-ring-color': config.primaryColor,
                    } as React.CSSProperties}
                    data-testid="input-cpf"
                  />
                  {(showErrors && errors.cpf) && <span className="text-[10px] text-red-500">{errors.cpf}</span>}
                </div>
              )}
              {config.showCnpj && (
                <div className="space-y-1">
                  <label className="block text-[11px] uppercase tracking-tight font-medium" style={{ color: config.textColor }}>{t.cnpjLabel}</label>
                  <input 
                    type="text"
                    value={formData.cnpj}
                    onChange={(e) => handleInputChange("cnpj", e.target.value)}
                    placeholder={t.cnpjPlaceholder}
                    className={`w-full h-11 px-3 rounded-md border ${(showErrors && errors.cnpj) ? 'border-red-500' : 'border-gray-300'} flex items-center text-sm focus:outline-none focus:ring-1 transition-all placeholder:text-gray-400`}
                    style={{ 
                      backgroundColor: config.backgroundColor, 
                      color: config.textColor,
                      // @ts-ignore
                      '--tw-ring-color': config.primaryColor,
                    } as React.CSSProperties}
                    data-testid="input-cnpj"
                  />
                  {(showErrors && errors.cnpj) && <span className="text-[10px] text-red-500">{errors.cnpj}</span>}
                </div>
              )}
              {config.showPhone && (
                <div className="space-y-1">
                  <label className="block text-[11px] uppercase tracking-tight font-medium" style={{ color: config.textColor }}>{t.phoneLabel}</label>
                  <PhoneInput
                    country={'br'}
                    enableSearch={true}
                    value={formData.phone}
                    onChange={(val) => handleInputChange("phone", val)}
                    inputStyle={{
                      width: '100%',
                      height: '44px',
                      backgroundColor: config.backgroundColor,
                      color: config.textColor,
                      borderColor: (showErrors && errors.phone) ? '#ef4444' : '#d1d5db',
                      fontSize: '14px'
                    }}
                    containerStyle={{
                      width: '100%'
                    }}
                    buttonStyle={{
                      backgroundColor: config.backgroundColor,
                      borderColor: (showErrors && errors.phone) ? '#ef4444' : '#d1d5db'
                    }}
                    dropdownStyle={{
                      backgroundColor: '#ffffff',
                      color: '#000000'
                    }}
                    placeholder="(00) 00000-0000"
                  />
                  {(showErrors && errors.phone) && <span className="text-[10px] text-red-500">{errors.phone}</span>}
                </div>
              )}
              {config.showAddress && (
                <>
                  <div className="space-y-1">
                    <label className="block text-[11px] uppercase tracking-tight font-medium" style={{ color: config.textColor }}>{t.zipLabel}</label>
                    <input 
                      type="text"
                      value={formData.zip}
                      onChange={(e) => handleInputChange("zip", e.target.value)}
                      placeholder={t.zipPlaceholder}
                      className={`w-full h-11 px-3 rounded-md border ${(showErrors && errors.zip) ? 'border-red-500' : 'border-gray-300'} flex items-center text-sm focus:outline-none focus:ring-1 transition-all placeholder:text-gray-400`}
                      style={{ 
                        backgroundColor: config.backgroundColor, 
                        color: config.textColor,
                        // @ts-ignore
                        '--tw-ring-color': config.primaryColor,
                      } as React.CSSProperties}
                      data-testid="input-zip"
                    />
                    {(showErrors && errors.zip) && <span className="text-[10px] text-red-500">{errors.zip}</span>}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2 space-y-1">
                      <label className="block text-[11px] uppercase tracking-tight font-medium" style={{ color: config.textColor }}>{t.streetLabel}</label>
                      <input 
                        type="text"
                        value={formData.street}
                        onChange={(e) => handleInputChange("street", e.target.value)}
                        placeholder={t.streetPlaceholder}
                        className={`w-full h-11 px-3 rounded-md border ${(showErrors && errors.street) ? 'border-red-500' : 'border-gray-300'} flex items-center text-sm focus:outline-none focus:ring-1 transition-all placeholder:text-gray-400`}
                        style={{ 
                          backgroundColor: config.backgroundColor, 
                          color: config.textColor,
                          // @ts-ignore
                          '--tw-ring-color': config.primaryColor,
                        } as React.CSSProperties}
                        data-testid="input-street"
                      />
                      {(showErrors && errors.street) && <span className="text-[10px] text-red-500">{errors.street}</span>}
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] uppercase tracking-tight font-medium" style={{ color: config.textColor }}>{t.numberLabel}</label>
                      <input 
                        type="text"
                        value={formData.number}
                        onChange={(e) => handleInputChange("number", e.target.value)}
                        placeholder={t.numberPlaceholder}
                        className={`w-full h-11 px-3 rounded-md border ${(showErrors && errors.number) ? 'border-red-500' : 'border-gray-300'} flex items-center text-sm focus:outline-none focus:ring-1 transition-all placeholder:text-gray-400`}
                        style={{ 
                          backgroundColor: config.backgroundColor, 
                          color: config.textColor,
                          // @ts-ignore
                          '--tw-ring-color': config.primaryColor,
                        } as React.CSSProperties}
                        data-testid="input-number"
                      />
                      {(showErrors && errors.number) && <span className="text-[10px] text-red-500">{errors.number}</span>}
                    </div>
                  </div>
                </>
              )}
            </div>

            {orderBumpProductsData.length > 0 && (
              <div className="p-4 space-y-4">
                <div className="flex items-center gap-2">
                  <Star className="w-4 h-4" style={{ fill: config.primaryColor, color: config.primaryColor }} />
                  <span className="font-bold text-sm" style={{ color: config.textColor }}>{t.youMayAlsoLike}:</span>
                </div>
                {orderBumpProductsData.map(p => {
                  const isSelected = orderBumpSelected.includes(p.id);
                  const toggleSelection = () => {
                    if (isSelected) {
                      setOrderBumpSelected(orderBumpSelected.filter(id => id !== p.id));
                    } else {
                      setOrderBumpSelected([...orderBumpSelected, p.id]);
                    }
                  };
                  return (
                    <div key={p.id} className="rounded-lg overflow-hidden border-2 border-dashed" style={{ borderColor: config.primaryColor, backgroundColor: config.backgroundColor }}>
                      <div className="flex items-start gap-3 p-3">
                        {p.imageUrl ? (
                          <img src={p.imageUrl} alt="" className="w-14 h-14 object-cover rounded bg-gray-900" />
                        ) : (
                          <div className="w-14 h-14 bg-gray-900 rounded flex items-center justify-center text-white font-bold text-sm">
                            {p.name.charAt(0)}
                          </div>
                        )}
                        <div className="flex-1">
                          <h4 className="font-bold text-sm" style={{ color: config.textColor }}>{p.name}</h4>
                          <p className="text-xs mt-0.5 line-clamp-1" style={{ color: `${config.textColor}99` }}>{p.description || t.additionalProduct}</p>
                          <div className="mt-1 font-bold text-sm" style={{ color: config.primaryColor }}>
                            + R$ {(p.price / 100).toFixed(2).replace('.', ',')}
                          </div>
                        </div>
                      </div>
                      <div 
                        className="flex items-center gap-2 p-3 cursor-pointer rounded-b-lg" 
                        style={{ backgroundColor: config.primaryColor, borderTop: `1px solid ${config.primaryColor}30` }}
                        onClick={toggleSelection}
                        data-testid={`order-bump-toggle-${p.id}`}
                      >
                        <Checkbox 
                          id={`order-bump-checkbox-${p.id}`}
                          checked={isSelected} 
                          onCheckedChange={() => {}}
                          onClick={(e) => e.stopPropagation()}
                          className="border-white/50 bg-white/20 data-[state=checked]:bg-white data-[state=checked]:text-black pointer-events-none"
                          data-testid={`checkbox-order-bump-${p.id}`} 
                        />
                        <span className="text-sm font-bold text-white">{t.addToOrder}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="p-4 space-y-3">
              <div id="paypal-button-container" className="min-h-[50px]">
                {!sdkLoaded && (
                  <div className="flex items-center justify-center py-4">
                    <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  </div>
                )}
              </div>
              <div className="pt-4">
                <h3 className="font-medium text-sm mb-3" style={{ color: config.textColor }}>{t.total}</h3>
                <div className="flex justify-between items-center text-xs mb-2">
                  <span style={{ color: `${config.textColor}99` }}>{product.name}</span>
                  <span className="font-medium" style={{ color: config.textColor }}>{(product.price / 100).toFixed(2).replace('.', ',')} US$</span>
                </div>
                {orderBumpSelected.map(id => {
                  const p = allProducts?.find(x => x.id === id);
                  if (!p) return null;
                  return (
                    <div key={p.id} className="flex justify-between items-center text-xs mb-2">
                      <span style={{ color: `${config.textColor}99` }}>{p.name}</span>
                      <span className="font-medium" style={{ color: config.textColor }}>{(p.price / 100).toFixed(2).replace('.', ',')} US$</span>
                    </div>
                  );
                })}
                <div className="flex justify-between items-center pt-2 border-t border-gray-100">
                  <span className="font-bold text-xs" style={{ color: config.textColor }}>{t.total}</span>
                  <span className="font-bold text-lg" style={{ color: config.primaryColor }} data-testid="total-price">
                    {(calculateTotal() / 100).toFixed(2).replace('.', ',')} US$
                  </span>
                </div>
                <Button 
                  className="w-full h-12 text-base font-bold mt-4"
                  style={{ backgroundColor: config.primaryColor }}
                  data-testid="button-buy-now"
                >
                  {config.payButtonText}
                </Button>
              </div>
            </div>
          </div>
        </div>

        {testimonials.length > 0 && (
          <div className="space-y-3">
            {testimonials.map((t) => (
              <div key={t.id} className="rounded-xl border border-gray-200 p-6 shadow-sm" style={{ backgroundColor: config.highlightColor }}>
                <div className="flex flex-col items-center text-center">
                  <div className="w-24 h-24 rounded-full overflow-hidden mb-4 border-2 border-white shadow-md" style={{ backgroundColor: config.backgroundColor }}>
                    {t.imageUrl ? (
                      <img src={t.imageUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-bold text-xl" style={{ color: `${config.textColor}66` }}>
                        {t.name.charAt(0)}
                      </div>
                    )}
                  </div>
                  <h4 className="font-bold text-lg mb-1" style={{ color: config.textColor }} data-testid={`testimonial-name-${t.id}`}>{t.name}</h4>
                  <div className="flex gap-1 mb-4">
                    {[...Array(t.rating)].map((_, i) => (
                      <Star key={i} className="w-5 h-5 fill-yellow-400 text-yellow-400" />
                    ))}
                  </div>
                  <p className="text-sm font-medium leading-relaxed italic" style={{ color: `${config.textColor}cc` }} data-testid={`testimonial-text-${t.id}`}>
                    "{t.text.replace(/^["']|["']$/g, '')}"
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <footer className="py-10 border-t border-gray-200 text-center space-y-6 px-4 mt-8">
        <div className="flex flex-wrap justify-center gap-6 text-[12px] font-medium" style={{ color: config.textColor }}>
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-gray-500" />
            <span>Pagamento 100% seguro</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-gray-500" />
            <span>Site protegido</span>
          </div>
          <div className="flex items-center gap-1.5">
            <CreditCard className="w-4 h-4 text-gray-500" />
            <span>Diversas formas de pagamento</span>
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-[13px] max-w-3xl mx-auto leading-relaxed opacity-70" style={{ color: config.textColor }}>
            Você está em uma página de checkout segura, criada com a tecnologia BerryPay. A responsabilidade pela oferta é do vendedor.
          </p>
          <p className="text-[13px] font-semibold opacity-70" style={{ color: config.textColor }} data-testid="footer-text">
            © 2026 BerryPay Inc. Todos os direitos reservados.
          </p>
        </div>
      </footer>
    </div>
  );
}
