import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default undefined;

/**
 * NativeTabs（iOS 27 Liquid Glass フローティングタブバー）の下部余白を返す。
 * 固定フッター（保存ボタン・一括選択バー等）やスクロール末尾がタブバーと重ならないための基準値。
 */
export function useBottomTabOverflow() {
  const insets = useSafeAreaInsets();
  return insets.bottom + 76;
}
