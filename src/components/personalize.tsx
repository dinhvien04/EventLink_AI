"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Sparkles } from "lucide-react";
import { useI18n } from "@/i18n/locale";

const Picker = dynamic(() => import("./recommendation-picker"));

export function Personalize({
  className = "button primary",
  catalogOnly = false,
  onAsk,
}: {
  className?: string;
  catalogOnly?: boolean;
  onAsk?: (title: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className={className}
        onClick={() => setOpen(true)}
      >
        <Sparkles size={18} aria-hidden="true" />
        {catalogOnly
          ? t("Lọc trong danh mục", "Use catalog filters")
          : t("Gợi ý cho tôi", "Find my event")}
      </button>
      {open &&
        createPortal(
          <Picker
            close={() => setOpen(false)}
            catalogOnly={catalogOnly}
            onAsk={onAsk}
          />,
          document.body,
        )}
    </>
  );
}
