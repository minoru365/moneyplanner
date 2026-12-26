import NumericInputModal, {
  type NumericInputModalColors,
} from "@/components/NumericInputModal";
import { formatMoneyInputDisplay, normalizeMoneyInput } from "@/lib/moneyInput";
import { evaluateMoneyInputForModal } from "@/lib/moneyInputEvaluation";

type MoneyInputModalProps = {
  visible: boolean;
  title: string;
  value: string;
  placeholder: string;
  colors: NumericInputModalColors;
  allowOperators?: boolean;
  allowNegative?: boolean;
  emptyValue?: number | null;
  useNativeModal?: boolean;
  onChange: (value: string) => void;
  onInvalidExpression?: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  pointsMode?: boolean;
  onDismiss?: () => void;
  switchField?: () => void;
  onMemo?: () => void;
};

export default function MoneyInputModal({
  visible,
  title,
  value,
  placeholder,
  colors,
  allowOperators = false,
  allowNegative = false,
  emptyValue = null,
  useNativeModal = true,
  onChange,
  onInvalidExpression,
  onCancel,
  pointsMode = false,
  switchField,
  onMemo,
  onConfirm,
  onDismiss,
}: MoneyInputModalProps) {
  const handleChange = (nextValue: string) => {
    onChange(normalizeMoneyInput(nextValue, { allowOperators, allowNegative }));
  };

  const handleEvaluate = allowOperators
    ? () => {
        const result = evaluateMoneyInputForModal(value, {
          allowNegative,
          emptyValue,
        });
        if (result.kind === "invalid") {
          onInvalidExpression?.();
          return;
        }
        onChange(result.value);
        onConfirm();
      }
    : undefined;

  return (
    <NumericInputModal
      visible={visible}
      title={title}
      value={value}
      displayValue={
        pointsMode
          ? Number(value).toLocaleString() + " pt"
          : formatMoneyInputDisplay(value, {
              allowOperators,
              allowNegative,
            })
      }
      placeholder={placeholder}
      colors={colors}
      allowOperators={allowOperators}
      allowNegative={allowNegative}
      onChange={handleChange}
      onEvaluate={handleEvaluate}
      onCancel={onCancel}
      pointsMode={pointsMode}
      switchField={switchField}
      onMemo={onMemo}
      onConfirm={onConfirm}
      onDismiss={onDismiss}
      useNativeModal={useNativeModal}
    />
  );
}
