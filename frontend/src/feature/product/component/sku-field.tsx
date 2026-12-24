import type { ComponentProps } from "react"
import { GeneratedCodeField } from "component/generated-code-field"
import { productService } from "feature/product/service/product"

type Props = Omit<
  ComponentProps<typeof GeneratedCodeField>,
  "generateCode" | "generationKey" | "generateLabel" | "canGenerate"
> & {
  name: string
  variant?: string
}

export function SkuField({ name, variant, ...props }: Props) {
  return (
    <GeneratedCodeField
      {...props}
      generateLabel="Generate SKU"
      generationKey={`${name}\n${variant || ""}`}
      canGenerate={!!name.trim() && (variant === undefined || !!variant.trim())}
      generateCode={async () => (await productService.generateSku(name, variant || "")).sku}
    />
  )
}
