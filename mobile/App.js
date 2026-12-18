import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import gameHtml from './gameHtml';

function GameScreen() {
  const insets = useSafeAreaInsets();
  const webRef = useRef(null);

  const safePayload = JSON.stringify({
    top: Math.round(insets.top || 0),
    bottom: Math.round(insets.bottom || 0),
    left: Math.round(insets.left || 0),
    right: Math.round(insets.right || 0),
  });

  const beforeLoadJs = `window.__SAFE_AREA__=${safePayload};true;`;

  useEffect(() => {
    webRef.current?.injectJavaScript(
      `window.__SAFE_AREA__=${safePayload};window.__setSafeArea&&window.__setSafeArea(window.__SAFE_AREA__);true;`
    );
  }, [safePayload]);

  return (
    <View style={styles.root}>
      <StatusBar style="light" backgroundColor="#0a0f34" translucent />
      <WebView
        ref={webRef}
        source={{ html: gameHtml, baseUrl: 'https://voxelrush.local/' }}
        injectedJavaScriptBeforeContentLoaded={beforeLoadJs}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        allowsLinkPreview={false}
        style={styles.web}
      />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <GameScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0a0f34',
  },
  web: {
    flex: 1,
    backgroundColor: '#0a0f34',
  },
});
