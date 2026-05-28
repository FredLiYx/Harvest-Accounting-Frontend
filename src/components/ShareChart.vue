<script setup lang="ts">
import { computed } from 'vue'
import type { CategoryShare } from '../types/accounting'

const props = defineProps<{
  title: string
  shares: CategoryShare[]
  currencySymbol: string
}>()

const colors = ['#2f7d6b', '#d45b35', '#4b75b8', '#a15b9d', '#b4892f', '#557f3f']

const gradient = computed(() => {
  let cursor = 0
  const total = props.shares.reduce((sum, share) => sum + share.amount, 0)

  if (total === 0) {
    return '#edf1f4'
  }

  return `conic-gradient(${props.shares
    .map((share, index) => {
      const start = cursor
      cursor += (share.amount / total) * 100
      return `${colors[index % colors.length]} ${start}% ${cursor}%`
    })
    .join(', ')})`
})
</script>

<template>
  <section class="share-panel">
    <div class="section-head">
      <h2>{{ title }}</h2>
    </div>
    <div class="share-layout">
      <div class="pie" :style="{ background: gradient }"></div>
      <ul>
        <li v-for="(share, index) in shares" :key="share.categoryId">
          <span class="swatch" :style="{ backgroundColor: colors[index % colors.length] }"></span>
          <span>{{ share.categoryName }}</span>
          <strong>{{ currencySymbol }}{{ share.amount.toFixed(2) }}</strong>
          <em>{{ share.percent }}%</em>
        </li>
        <li v-if="shares.length === 0" class="empty-line">暂无数据</li>
      </ul>
    </div>
  </section>
</template>
