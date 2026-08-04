import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig({
  base: '/pdf/',
  plugins: [vue()],
  build: {
    // element-plus 整包体积较大（gzip 后约 328KB），但已单独拆成 chunk 可长期缓存，
    // 不属于需要处理的问题，调高阈值以消除这条预期内的体积告警。
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      // 屏蔽第三方库 @vueuse/core（经 element-plus 间接引入）里 /* #__PURE__ */
      // 注释位置不被 Rolldown 识别的告警。这是上游库的注释写法问题，非本项目代码，
      // 不影响构建结果，忽略即可避免每次构建刷屏。
      onwarn(warning, defaultHandler) {
        if (warning.code === 'INVALID_ANNOTATION' && /@vueuse[\\/]core/.test(warning.message || '')) {
          return;
        }
        defaultHandler(warning);
      },
      output: {
        // 把体积较大的第三方库拆成独立 chunk：
        // 各库单独缓存，主包不再一次性打成 2MB，首屏与后续更新都更快命中缓存。
        codeSplitting: {
          groups: [
            { name: 'pdfjs', test: /[\\/]node_modules[\\/]pdfjs-dist[\\/]/ },
            { name: 'pdf-lib', test: /[\\/]node_modules[\\/]pdf-lib[\\/]/ },
            { name: 'element-plus', test: /[\\/]node_modules[\\/]element-plus[\\/]/ },
            { name: 'vue-vendor', test: /[\\/]node_modules[\\/]@?vue[\\/]/ },
          ],
        },
      },
    },
  },
})
