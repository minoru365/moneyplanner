import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default undefined;

/**
 * NativeTabs（iOS 27 Liquid Glass フローティングタブバー）の下部余白を返す。
 * iOS の NativeTabs 配下では `insets.bottom` 自体にタブバー高さが含まれるため、
 * 固定加算すると二重計上になり下部へ不自然な空白が生じる。呼び出し側が用途別に
 * +8（固定フッター）や +24（スクロール末尾）を加える基準値としてそのまま返す。
 */
export function useBottomTabOverflow() {
  const insets = useSafeAreaInsets();
  return insets.bottom;
}
