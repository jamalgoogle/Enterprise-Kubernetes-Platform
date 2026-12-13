{{/* Standard labels. Call with: (dict "root" $ "name" $name "component" $svc.component) */}}
{{- define "ecommerce.labels" -}}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/part-of: enterprise-k8s-platform
app.kubernetes.io/component: {{ .component }}
app.kubernetes.io/version: {{ .root.Chart.AppVersion | quote }}
environment: {{ .root.Values.global.environment }}
managed-by: helm
{{- end -}}

{{- define "ecommerce.selector" -}}
app.kubernetes.io/name: {{ . }}
{{- end -}}

{{- define "ecommerce.image" -}}
{{ .root.Values.global.imageRegistry }}/{{ .name }}:{{ .root.Values.global.imageTag }}
{{- end -}}
