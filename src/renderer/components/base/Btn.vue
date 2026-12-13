<template>
  <button
    :class="[$style.btn, {[$style.min]: min}, {[$style.outline]: outline}]"
    tabindex="0"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>

<script>
export default {
  props: {
    min: {
      type: Boolean,
    },
    outline: {
      type: Boolean,
      default: false,
    },
    disabled: {
      type: Boolean,
      default: false,
    },
  },
}
</script>


<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.btn {
  display: inline-block;
  border: none;
  // 凹槽玻璃：面板上的次级按钮
  border-radius: var(--fmd-radius-sm);
  cursor: pointer;
  padding: 8px 15px;
  color: var(--fmd-foreground);
  outline: none;
  transition:
    background-color .18s ease,
    box-shadow .18s ease,
    transform .25s var(--fmd-ease);
  background: var(--fmd-recessed-skin);
  box-shadow: var(--fmd-recessed-light);
  font-size: 14px;
  font-weight: 500;
  &[disabled] {
    opacity: .4;
    cursor: default;
  }

  &.outline {
    background: transparent;
    box-shadow: none;
  }

  &:hover {
    background: var(--fmd-glass-hover-skin);
  }
  &:active {
    background: var(--fmd-glass-active);
    transform: scale(.97);
  }
}

.min {
  padding: 3px 8px;
  font-size: 12px;
}

</style>
