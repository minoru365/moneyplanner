#import <React/RCTEventEmitter.h>
#import <UIKit/UIKit.h>

// Implemented in NanboPhoneSiri.swift and NanboWatchAI.swift.
// Resolved at runtime so this file does not depend on "<Module>-Swift.h".
@interface NSObject (NanboPhoneSiriRuntime)
+ (nullable NSString *)consume;
+ (void)clear;
+ (void)refreshShortcuts;
@end

@interface NSObject (NanboSiriAIClassify)
+ (void)classifyText:(NSString *)text scope:(NSString *)scope catalog:(NSString *)catalog
               reply:(void (^)(NSDictionary *))reply;
@end

@interface NanboSiriBridge : RCTEventEmitter
@property(nonatomic) BOOL listening;
@end

@implementation NanboSiriBridge
RCT_EXPORT_MODULE()
+ (BOOL)requiresMainQueueSetup { return YES; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }
- (NSArray<NSString *> *)supportedEvents { return @[@"NanboSiriInput"]; }

- (void)startObserving {
  if (self.listening) return;
  self.listening = YES;
  [NSNotificationCenter.defaultCenter addObserver:self
                                         selector:@selector(handleSiriInput)
                                             name:@"NanboPhoneSiriDidReceiveInput"
                                           object:nil];
}

- (void)stopObserving {
  if (!self.listening) return;
  self.listening = NO;
  [NSNotificationCenter.defaultCenter removeObserver:self
                                                name:@"NanboPhoneSiriDidReceiveInput"
                                              object:nil];
}

- (void)dealloc {
  [NSNotificationCenter.defaultCenter removeObserver:self];
}

// 発話本文はイベントに乗せず通知だけ送る。JS側が認証・世帯確認後に consumePendingInput で1回だけ取得する。
- (void)handleSiriInput {
  if (!self.listening) return;
  [self sendEventWithName:@"NanboSiriInput" body:@{}];
}

RCT_EXPORT_METHOD(consumePendingInput:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  Class siri = NSClassFromString(@"NanboPhoneSiri");
  if (!siri || ![siri respondsToSelector:@selector(consume)]) {
    resolve(NSNull.null);
    return;
  }
  NSString *text = [siri consume];
  resolve(text ?: NSNull.null);
}

RCT_EXPORT_METHOD(clearPendingInput) {
  Class siri = NSClassFromString(@"NanboPhoneSiri");
  if (siri && [siri respondsToSelector:@selector(clear)]) {
    [siri clear];
  }
}

RCT_EXPORT_METHOD(refreshShortcuts) {
  Class siri = NSClassFromString(@"NanboPhoneSiri");
  if (siri && [siri respondsToSelector:@selector(refreshShortcuts)]) {
    [siri refreshShortcuts];
  }
}

// オンデバイスApple Intelligenceでカテゴリ・内訳を推測する。書き込み・永続化・ログ出力はしない。
RCT_EXPORT_METHOD(classifyInput:(NSString *)text
                  scope:(NSString *)scope
                  catalog:(NSString *)catalog
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  Class ai = NSClassFromString(@"NanboWatchAI");
  if (!ai || ![text isKindOfClass:NSString.class] || ![scope isKindOfClass:NSString.class] ||
      ![catalog isKindOfClass:NSString.class] ||
      UIApplication.sharedApplication.applicationState == UIApplicationStateBackground) {
    resolve(@{@"available": @NO});
    return;
  }
  [ai classifyText:text scope:scope catalog:catalog reply:^(NSDictionary *result) {
    resolve(result ?: @{@"available": @NO});
  }];
}
@end
