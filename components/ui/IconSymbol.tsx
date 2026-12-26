// Fallback for using MaterialIcons on Android and web.

import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { type SFSymbol, type SymbolWeight } from 'expo-symbols';
import { ComponentProps } from 'react';
import { type OpaqueColorValue, type StyleProp, type TextStyle } from 'react-native';

type IconMapping = Partial<Record<SFSymbol, ComponentProps<typeof MaterialIcons>['name']>>;
export type IconSymbolName = keyof typeof MAPPING;

/**
 * Add your SF Symbols to Material Icons mappings here.
 * - see Material Icons in the [Icons Directory](https://icons.expo.fyi).
 * - see SF Symbols in the [SF Symbols](https://developer.apple.com/sf-symbols/) app.
 */
const MAPPING = {
  // ナビゲーション・共通UI
  'house.fill': 'home',
  'paperplane.fill': 'send',
  'chevron.left.forwardslash.chevron.right': 'code',
  'chevron.right': 'chevron-right',
  'chevron.left': 'chevron-left',
  'chevron.down': 'expand-more',
  'chevron.up': 'expand-less',
  'plus.circle.fill': 'add-circle',
  'plus': 'add',
  'list.bullet': 'list',
  'chart.bar.fill': 'bar-chart',
  'chart.pie.fill': 'pie-chart',
  'calendar': 'calendar-today',
  'gearshape.fill': 'settings',
  'questionmark.circle.fill': 'help',
  'trash': 'delete',
  'trash.fill': 'delete',
  'pencil': 'edit',
  'checkmark': 'check',
  'checkmark.circle.fill': 'check-circle',
  'xmark': 'close',
  'xmark.circle.fill': 'cancel',
  'square.and.arrow.up': 'ios-share',
  'square.and.arrow.down': 'file-download',
  'bag': 'shopping-bag',
  'bag.fill': 'shopping-bag',
  'creditcard': 'credit-card',
  'creditcard.fill': 'credit-card',
  'building.columns': 'account-balance',
  'building.columns.fill': 'account-balance',
  'tag': 'local-offer',
  'tag.fill': 'local-offer',
  'storefront': 'storefront',
  'storefront.fill': 'storefront',
  'note.text': 'notes',
  'magnifyingglass': 'search',
  'slider.horizontal.3': 'tune',
  'arrow.counterclockwise': 'restore',
  'person.2': 'group',
  'person.2.fill': 'group',
  'person.crop.circle': 'account-circle',
  'person.crop.circle.fill': 'account-circle',
  'qrcode': 'qr-code-2',
  'paintbrush.fill': 'palette',
  'clock': 'schedule',
  'clock.fill': 'schedule',
  'rectangle.portrait.and.arrow.right': 'logout',
  'exclamationmark.triangle': 'warning',
  'exclamationmark.triangle.fill': 'warning',
  'doc.on.doc': 'content-copy',
  'folder.fill': 'folder',
  'wrench.and.screwdriver': 'build',
  'info.circle': 'info-outline',
  'wifi.slash': 'wifi-off',

  // カテゴリ用アイコンセット（食事・グルメ）
  'fork.knife': 'restaurant',
  'cart.fill': 'shopping-cart',
  'cup.and.saucer.fill': 'local-cafe',
  'wineglass.fill': 'wine-bar',
  'takeoutbag.and.cup.and.straw.fill': 'takeout-dining',
  'birthday.cake.fill': 'cake',

  // カテゴリ用アイコンセット（暮らし・固定費）
  'bolt.fill': 'bolt',
  'flame.fill': 'local-fire-department',
  'drop.fill': 'water-drop',
  'wifi': 'wifi',
  'iphone': 'smartphone',

  // カテゴリ用アイコンセット（買い物・日用品）
  'basket.fill': 'shopping-basket',
  'tshirt.fill': 'checkroom',
  'scissors': 'content-cut',
  'gift.fill': 'card-giftcard',
  'sofa.fill': 'weekend',

  // カテゴリ用アイコンセット（移動・クルマ）
  'tram.fill': 'train',
  'car.fill': 'directions-car',
  'fuelpump.fill': 'local-gas-station',
  'bus.fill': 'directions-bus',
  'airplane': 'flight',

  // カテゴリ用アイコンセット（趣味・学び・健康）
  'gamecontroller.fill': 'sports-esports',
  'film.fill': 'movie',
  'music.note': 'music-note',
  'book.fill': 'menu-book',
  'cross.case.fill': 'medical-services',
  'figure.run': 'directions-run',
  'pawprint.fill': 'pets',

  // カテゴリ用アイコンセット（お金・仕事・その他）
  'yensign.circle.fill': 'currency-yen',
  'banknote.fill': 'payments',
  'chart.line.uptrend.xyaxis': 'trending-up',
  'briefcase.fill': 'work',
  'doc.text.fill': 'description',
  'star.fill': 'star',
} as const satisfies IconMapping;

/**
 * An icon component that uses native SF Symbols on iOS, and Material Icons on Android and web.
 * This ensures a consistent look across platforms, and optimal resource usage.
 * Icon `name`s are based on SF Symbols and require manual mapping to Material Icons.
 */
export function IconSymbol({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconSymbolName;
  size?: number;
  color: string | OpaqueColorValue;
  style?: StyleProp<TextStyle>;
  weight?: SymbolWeight;
}) {
  return <MaterialIcons color={color} size={size} name={MAPPING[name]} style={style} />;
}
