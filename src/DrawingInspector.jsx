import { ColorField } from "./StyleControls";
import React, { useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignHorizontalJustifyStart,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignHorizontalSpaceBetween,
  AlignVerticalSpaceBetween,
  ArrowDownToLine,
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Bold,
  Check,
  Italic,
  PaintRoller,
  PanelRightClose,
  Pipette,
  Star,
  SlidersHorizontal,
  RotateCcw,
} from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { FONT_FAMILY, arialFaces } from "./drawingEngine";
import { checkColor, borders, fills, inks, favorites } from "./drawingColors.mjs";
import { saveDefaults, baseStyle } from "./drawingStyles";

export function Palette({ label, colors, value, change, icon, caption = label }) {
  const selected = value.toLowerCase();
  return (
    <div className="di-colors" role="group" aria-label={label}>
      <div className="di-line">
        {icon}
        <span>{caption}</span>
        <small className="di-hex">
          {!value ? t("Várias cores") : value === "transparent" ? t("Sem fundo") : value.toUpperCase()}
        </small>
        <label className="di-picker" title={t("Cor personalizada")}>
          <Pipette size={14} />
          <ColorField aria-label={t("Cor personalizada") + " · " + label}
            value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
            onChange={(e) => change(e.target.value)}
          />
        </label>
      </div>
      <div className="di-grid">
        {colors.map((color) => {
          const name = label + " · " + (color === "transparent" ? t("Sem fundo") : color.toUpperCase());
          return (
            <button
              key={color}
              title={name}
              aria-label={name}
              aria-pressed={selected === color}
              style={{ backgroundColor: color, color: checkColor(color) }}
              className={color === "transparent" ? "di-empty" : ""}
              onClick={() => change(color)}
            >
              {selected === color && <Check size={15} strokeWidth={3} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Choice({ label, items, active, change }) {
  return (
    <div className="di-options" role="group" aria-label={label}>
      {items.map(([value, name, icon]) => (
        <button
          key={name}
          title={name}
          aria-label={name}
          aria-pressed={active === value}
          onClick={() => change(value)}
        >
          {icon}
        </button>
      ))}
    </div>
  );
}
const alignBoxes = [
  ["alignLeft", "Alinhar à esquerda", AlignHorizontalJustifyStart],
  ["alignHorizontallyCentered", "Centralizar na horizontal", AlignHorizontalJustifyCenter],
  ["alignRight", "Alinhar à direita", AlignHorizontalJustifyEnd],
  ["alignTop", "Alinhar ao topo", AlignVerticalJustifyStart],
  ["alignVerticallyCentered", "Centralizar na vertical", AlignVerticalJustifyCenter],
  ["alignBottom", "Alinhar à base", AlignVerticalJustifyEnd],
];
const distributeBoxes = [
  ["distributeHorizontally", "Distribuir na horizontal", AlignHorizontalSpaceBetween],
  ["distributeVertically", "Distribuir na vertical", AlignVerticalSpaceBetween],
];
const layers = [
  ["sendToBack", "Enviar para o fundo", ArrowDownToLine],
  ["sendBackward", "Recuar uma camada", ArrowDown],
  ["bringForward", "Avançar uma camada", ArrowUp],
  ["bringToFront", "Trazer para a frente", ArrowUpToLine],
];
function Actions({ label, items, run, disabled }) {
  return (
    <div className="di-options" role="group" aria-label={label}>
      {items.map(([action, title, Icon]) => (
        <button
          key={action}
          title={t(title)}
          aria-label={t(title)}
          disabled={disabled}
          onClick={() => run(action)}
        >
          <Icon size={16} />
        </button>
      ))}
    </div>
  );
}

const presets = ["Entrada", "Modelo", "Saída", "Etapa", "Atenção", "Erro"];
const faces = [
  ["Arial", FONT_FAMILY.Helvetica],
  ["Nunito", FONT_FAMILY.Nunito],
  ["Cascadia", FONT_FAMILY.Cascadia],
  ["Excalifont", FONT_FAMILY.Excalifont],
  ["Virgil", 1],
  ["Lilita One", 7],
  ["Comic Shanns", 8],
  ["Liberation Sans", 9],
];
export default function DrawingInspector({
  style,
  apply,
  canPaint,
  brush,
  toggleBrush,
  close,
  notice,
  native,
  toggleNative,
  count,
  onlyBoxes,
  run,
  guides,
}) {
  const variant = arialFaces.indexOf(style.fontFamily);
  const [size, setSize] = useState(null);
  const sliding = useRef(false);
  const finishOpacity = (e) => {
    if (!sliding.current) return;
    sliding.current = false;
    run("changeOpacity", +e.currentTarget.value);
  };
  const arranging = onlyBoxes && count > 1;
  const sizeCommit = () => {
    if (size && Number.isFinite(+size))
      apply({ fontSize: Math.min(200, Math.max(6, Math.round(+size))) });
    setSize(null);
  };
  return (
    <aside
      className="drawing-inspector"
      aria-label={t("Estilo da caixa")}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header>
        <strong>{t("Estilo da caixa")}</strong>
        <button
          onClick={toggleNative}
          title={t("Controles originais")}
          aria-label={t("Controles originais")}
          aria-pressed={native}
        >
          <SlidersHorizontal size={16} />
        </button>
        <button onClick={close} title={t("Recolher estilos")} aria-label={t("Recolher estilos")}>
          <PanelRightClose size={17} />
        </button>
      </header>
      <div className="di-content">
        {!arranging && (
          <button
            className="di-brush"
            onClick={toggleBrush}
            disabled={!canPaint && !brush}
            aria-pressed={!!brush}
            aria-label={t("Pincel de formatação")}
            title={t(
              "Selecione uma caixa, ative o pincel e clique no destino. Shift mantém o pincel ativo.",
            )}
          >
            <PaintRoller size={17} />
            {brush ? t("Clique na caixa de destino") : t("Pincel de formatação")}
            {brush && <kbd>Esc</kbd>}
          </button>
        )}
        {brush && <p className="di-brush-hint">{t("Segure Shift para aplicar em várias caixas.")}</p>}
        {arranging && (
          <div className="di-arrange">
            <div>
              <div className="di-line">{t("Alinhar caixas")}</div>
              <Actions label={t("Alinhar caixas")} items={alignBoxes} run={run} />
            </div>
            <div title={count < 3 ? t("Selecione três ou mais caixas") : undefined}>
              <div className="di-line">{t("Distribuir")}</div>
              <Actions label={t("Distribuir")} items={distributeBoxes} run={run} disabled={count < 3} />
            </div>
          </div>
        )}
        <div className="di-line">
          {t("Favoritos")}
          <small>
            {count
              ? count === 1
                ? t("1 selecionada")
                : t("{0} selecionadas", count)
              : t("Novas caixas")}
          </small>
        </div>
        <div className="di-presets">
          {favorites.map((item, i) => (
            <button
              key={i}
              aria-label={t(presets[i])}
              title={t(presets[i])}
              style={{
                backgroundColor: item.backgroundColor,
                borderColor: item.strokeColor,
                color: item.ink,
              }}
              aria-pressed={
                item.backgroundColor === style.backgroundColor && item.strokeColor === style.strokeColor
              }
              onClick={() => apply(item)}
            >
              Aa
            </button>
          ))}
        </div>
        <Palette
          label={t("Fundo")}
          colors={fills}
          value={style.backgroundColor}
          change={(backgroundColor) => apply({ backgroundColor, fillStyle: "solid" })}
        />
        <Palette
          label={t("Borda")}
          colors={borders}
          value={style.strokeColor}
          change={(strokeColor) => apply({ strokeColor })}
        />
        <Palette label={t("Texto")} colors={inks} value={style.ink} change={(ink) => apply({ ink })} />
        <div className="di-shape">
          <div>
            <div className="di-line">{t("Espessura")}</div>
            <Choice
              label={t("Espessura")}
              items={[1, 2, 4].map((w) => [w, w + " px", <i style={{ borderTopWidth: w }} />])}
              active={style.strokeWidth}
              change={(strokeWidth) => apply({ strokeWidth })}
            />
          </div>
          <div>
            <div className="di-line">{t("Cantos")}</div>
            <Choice
              label={t("Cantos")}
              items={[
                [false, t("Retos"), <b />],
                [true, t("Arredondados"), <b style={{ borderRadius: 5 }} />],
              ]}
              active={style.rounded}
              change={(rounded) => apply({ rounded })}
            />
          </div>
          <div>
            <div className="di-line">{t("Traço")}</div>
            <Choice
              label={t("Traço")}
              items={[
                ["solid", t("Contínuo")],
                ["dashed", t("Tracejado")],
                ["dotted", t("Pontilhado")],
              ].map(([v, n]) => [v, n, <i style={{ borderTopStyle: v }} />])}
              active={style.strokeStyle}
              change={(strokeStyle) => apply({ strokeStyle })}
            />
          </div>
        </div>
        <div className="di-row">
          <label>
            <input
              type="checkbox"
              checked={style.roughness === 0}
              onChange={(e) => apply({ roughness: e.target.checked ? 0 : 1 })}
            />
            {t("Arquiteto")}
          </label>
          <label>
            <input type="checkbox" checked={guides} onChange={() => run("objectsSnapMode")} />
            {t("Guias de alinhamento")}
          </label>
        </div>
        <div className="di-line">{t("Fonte")}</div>
        <div className="di-row">
          <select
            aria-label={t("Fonte")}
            value={variant >= 0 ? FONT_FAMILY.Helvetica : style.fontFamily}
            onChange={(e) => apply({ fontFamily: +e.target.value })}
          >
            {faces.map(([name, id]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <input
            type="number"
            aria-label={t("Tamanho da fonte")}
            min="6"
            max="200"
            value={size ?? style.fontSize}
            onChange={(e) => setSize(e.target.value)}
            onBlur={sizeCommit}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.target.blur();
            }}
          />
          {[Bold, Italic].map((Icon, i) => {
            const flag = i + 1,
              name = t(i ? "Itálico" : "Negrito") + " · Arial";
            return (
              <button
                key={i}
                title={name}
                aria-label={name}
                aria-pressed={variant >= 0 && !!(variant & flag)}
                onClick={() => apply({ fontFamily: arialFaces[Math.max(0, variant) ^ flag] })}
              >
                <Icon size={15} />
              </button>
            );
          })}
        </div>
        <div className="di-line">{t("Alinhar texto")}</div>
        <div className="di-pair">
          <Choice
            label={t("Alinhamento horizontal")}
            items={[
              ["left", t("Esquerda"), <AlignLeft size={16} />],
              ["center", t("Centro"), <AlignCenter size={16} />],
              ["right", t("Direita"), <AlignRight size={16} />],
            ]}
            active={style.textAlign}
            change={(textAlign) => apply({ textAlign })}
          />
          <Choice
            label={t("Alinhamento vertical")}
            items={[
              ["top", t("Texto no topo"), <AlignVerticalJustifyStart size={16} />],
              ["middle", t("Texto no meio"), <AlignVerticalJustifyCenter size={16} />],
              ["bottom", t("Texto na base"), <AlignVerticalJustifyEnd size={16} />],
            ]}
            active={style.verticalAlign}
            change={(verticalAlign) => apply({ verticalAlign })}
          />
        </div>
        <div className="di-pair">
          <label className="di-opacity">
            <span className="di-line">
              {t("Opacidade")}
              <small>{style.opacity}%</small>
            </span>
            <input
              aria-label={t("Opacidade")}
              type="range"
              min="0"
              max="100"
              step="1"
              value={style.opacity}
              onPointerDown={(e) => {
                if (e.button !== 0 || !onlyBoxes) return;
                sliding.current = true;
              }}
              onChange={(e) => {
                const opacity = +e.target.value;
                if (sliding.current || !onlyBoxes) apply({ opacity }, false, sliding.current);
                else run("changeOpacity", opacity, true);
              }}
              onPointerUp={finishOpacity}
              onPointerCancel={finishOpacity}
              onBlur={finishOpacity}
            />
          </label>
          <div>
            <div className="di-line">{t("Camadas")}</div>
            <Actions label={t("Camadas")} items={layers} run={run} disabled={!onlyBoxes} />
          </div>
        </div>
      </div>
      <footer>
        <button
          onClick={() => {
            saveDefaults(style);
            notice(t("Padrão salvo para novos desenhos."));
          }}
        >
          <Star size={15} />
          {t("Salvar como padrão")}
        </button>
        <button
          aria-label={t("Restaurar padrão")}
          title={t("Restaurar padrão")}
          onClick={() => {
            saveDefaults(baseStyle);
            apply(baseStyle, true);
            notice(t("Padrão restaurado."));
          }}
        >
          <RotateCcw size={15} />
        </button>
      </footer>
    </aside>
  );
}
