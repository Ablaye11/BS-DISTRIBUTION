import React from 'react';
import { Printer, CheckCircle2 } from 'lucide-react';

export interface PrintConfirmModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  reference?: string;
  dateHeure?: string;
  details?: string;
  onPrint: () => void;
  onClose: () => void;
  printButtonText?: string;
}

export const PrintConfirmModal: React.FC<PrintConfirmModalProps> = ({
  isOpen,
  title,
  subtitle,
  reference,
  dateHeure,
  details,
  onPrint,
  onClose,
  printButtonText = 'Imprimer la Fiche A4'
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
          <CheckCircle2 className="w-8 h-8" />
        </div>

        <div>
          <h3 className="text-lg font-black text-slate-900 tracking-tight">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
        </div>

        {(reference || dateHeure || details) && (
          <div className="bg-slate-50 rounded-2xl p-3 border border-slate-100 text-left space-y-1 text-xs">
            {reference && (
              <div className="flex justify-between">
                <span className="text-slate-400 font-medium">Référence :</span>
                <span className="font-mono font-bold text-slate-900">{reference}</span>
              </div>
            )}
            {dateHeure && (
              <div className="flex justify-between">
                <span className="text-slate-400 font-medium">Enregistré le :</span>
                <span className="font-bold text-slate-900">{dateHeure}</span>
              </div>
            )}
            {details && (
              <div className="text-[11px] text-slate-600 pt-1 border-t border-slate-200/60">
                {details}
              </div>
            )}
          </div>
        )}

        <p className="text-xs text-slate-600 font-medium">
          L'enregistrement est validé dans le système. Souhaitez-vous générer et imprimer la fiche A4 officielle dès maintenant pour vos archives ?
        </p>

        <div className="grid grid-cols-2 gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={() => {
              onPrint();
              onClose();
            }}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs inline-flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{printButtonText}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

