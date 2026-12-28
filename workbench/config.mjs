export const config={
  "slug": "sheetstride",
  "fields": [
    {
      "id": "doc",
      "label": "Source records",
      "value": "[\n {\"sku\":\"0012\",\"item\":\"Coffee\",\"qty\":8,\"price\":3.25},\n {\"sku\":\"0037\",\"item\":\"Tea\",\"qty\":4,\"price\":2.5},\n {\"sku\":\"0048\",\"item\":\"Cocoa\",\"qty\":2,\"price\":4}\n]",
      "kind": "text",
      "rows": 6
    },
    {
      "id": "columns",
      "label": "Columns in export order",
      "value": "sku\nitem\nqty\nprice",
      "kind": "text",
      "rows": 4
    },
    {
      "id": "sort",
      "label": "Sort by · optional",
      "value": "qty",
      "kind": "line"
    },
    {
      "id": "order",
      "label": "Order",
      "value": "down",
      "kind": "select",
      "options": [
        [
          "down",
          "Descending"
        ],
        [
          "up",
          "Ascending"
        ]
      ]
    }
  ]
}
