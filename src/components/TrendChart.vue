<script setup lang="ts">
import { computed } from 'vue'
import type { PeriodSummary } from '../types/accounting'

const props = defineProps<{
  points: PeriodSummary[]
}>()

const width = 720
const height = 220
const padding = 28

const maxValue = computed(() =>
  Math.max(1, ...props.points.flatMap((point) => [point.income, point.expense, Math.abs(point.net)])),
)

const xFor = (index: number) => {
  const steps = Math.max(props.points.length - 1, 1)
  return padding + ((width - padding * 2) / steps) * index
}

const yFor = (value: number) =>
  height - padding - (Math.max(value, 0) / maxValue.value) * (height - padding * 2)

const buildPath = (key: 'income' | 'expense') =>
  props.points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${xFor(index)} ${yFor(point[key])}`)
    .join(' ')
</script>

<template>
  <svg class="trend-chart" :viewBox="`0 0 ${width} ${height}`" role="img" aria-label="收支趋势图">
    <line :x1="padding" :y1="height - padding" :x2="width - padding" :y2="height - padding" />
    <path class="income-line" :d="buildPath('income')" />
    <path class="expense-line" :d="buildPath('expense')" />
    <g v-for="(point, index) in points" :key="point.label">
      <circle class="income-dot" :cx="xFor(index)" :cy="yFor(point.income)" r="4" />
      <circle class="expense-dot" :cx="xFor(index)" :cy="yFor(point.expense)" r="4" />
      <text :x="xFor(index)" :y="height - 8">{{ point.label }}</text>
    </g>
  </svg>
</template>
