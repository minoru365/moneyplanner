#import <React/RCTEventEmitter.h>
#import <WatchConnectivity/WatchConnectivity.h>
#import <UIKit/UIKit.h>

// Implemented in NanboWatchAI.swift. Resolved at runtime so this file does not
// depend on the generated "<Module>-Swift.h" header name.
@interface NSObject (NanboWatchAIClassify)
+ (void)classifyText:(NSString *)text scope:(NSString *)scope catalog:(NSString *)catalog
               reply:(void (^)(NSDictionary *))reply;
@end

@interface NanboWatchBridge : RCTEventEmitter <WCSessionDelegate>
@property(nonatomic) BOOL listening;
@property(nonatomic) BOOL revokePending;
// Last catalog published to this Watch. Cleared on revoke; classification is
// only answered for the same scope while the signed-in session is observing.
@property(nonatomic, copy) NSString *catalog;
@end

@implementation NanboWatchBridge
RCT_EXPORT_MODULE()
+ (BOOL)requiresMainQueueSetup { return YES; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }
- (NSArray<NSString *> *)supportedEvents { return @[@"NanboRequest"]; }

- (void)startObserving {
  if (![WCSession isSupported]) return;
  self.listening = YES;
  WCSession.defaultSession.delegate = self;
  [WCSession.defaultSession activateSession];
}

- (void)stopObserving { self.listening = NO; }

- (void)session:(WCSession *)session activationDidCompleteWithState:(WCSessionActivationState)state
          error:(NSError *)error {
  dispatch_async(dispatch_get_main_queue(), ^{ [self refresh]; });
}
- (void)sessionDidBecomeInactive:(WCSession *)session {}
- (void)sessionDidDeactivate:(WCSession *)session { [session activateSession]; }

- (void)session:(WCSession *)session didReceiveApplicationContext:(NSDictionary *)context {
  dispatch_async(dispatch_get_main_queue(), ^{ [self refresh]; });
}
- (void)sessionWatchStateDidChange:(WCSession *)session {
  dispatch_async(dispatch_get_main_queue(), ^{ [self refresh]; });
}

// Live suggestion only. Never writes, never touches the queue, never logs the text.
- (void)session:(WCSession *)session didReceiveMessage:(NSDictionary<NSString *, id> *)message
   replyHandler:(void (^)(NSDictionary<NSString *, id> *))replyHandler {
  dispatch_async(dispatch_get_main_queue(), ^{
    NSString *text = message[@"classify"];
    NSString *scope = message[@"scope"];
    Class ai = NSClassFromString(@"NanboWatchAI");
    if (!self.listening || self.revokePending || !self.catalog || !ai ||
        ![text isKindOfClass:NSString.class] || ![scope isKindOfClass:NSString.class]) {
      replyHandler(@{@"available": @NO});
      return;
    }
    [ai classifyText:text scope:scope catalog:self.catalog reply:^(NSDictionary *result) {
      replyHandler(result ?: @{@"available": @NO});
    }];
  });
}

RCT_EXPORT_METHOD(refresh) {
  if (![WCSession isSupported]) return;
  WCSession *session = WCSession.defaultSession;
  if (session.activationState != WCSessionActivationStateActivated ||
      !session.paired || !session.watchAppInstalled) return;
  if (self.revokePending) {
    if ([session updateApplicationContext:@{@"revoked": @YES} error:nil]) self.revokePending = NO;
    return;
  }
  if (self.listening && UIApplication.sharedApplication.applicationState == UIApplicationStateActive) {
    NSString *queue = session.receivedApplicationContext[@"queue"];
    [self sendEventWithName:@"NanboRequest" body:[queue isKindOfClass:NSString.class] ? queue : @"{}"];
  }
}

RCT_EXPORT_METHOD(revoke) {
  if (![WCSession isSupported]) return;
  self.revokePending = YES;
  self.catalog = nil;
  WCSession.defaultSession.delegate = self;
  [WCSession.defaultSession activateSession];
  [self refresh];
}

RCT_EXPORT_METHOD(resumeSync) {
  self.revokePending = NO;
  [self refresh];
}

RCT_EXPORT_METHOD(publish:(NSString *)catalog) {
  if (!self.listening || self.revokePending || ![WCSession isSupported] ||
      UIApplication.sharedApplication.applicationState != UIApplicationStateActive) return;
  self.catalog = catalog;
  WCSession *session = WCSession.defaultSession;
  if (session.activationState == WCSessionActivationStateActivated && session.watchAppInstalled) {
    [session updateApplicationContext:@{@"catalog": catalog} error:nil];
  }
}
@end
