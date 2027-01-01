import {
  SettingCardLabel,
  SettingCardSelect,
  SettingCardShortTextInput,
  SettingCardSwitch,
} from "@/components/admin/SettingCard";
import { updateSettingsWithToast, useSettings } from "@/lib/api";
import { Button, Text } from "@/components/admin/ui";
import LastSignInMethodDialog from "@/components/admin/LastSignInMethodDialog";
import { remainingSignInMethods } from "@/lib/signInMethods";
import { useTranslation } from "react-i18next";
import SettingsPageSkeleton from "@/components/admin/SettingsPageSkeleton";
import React from "react";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import { renderProviderInputs } from "@/utils/renderProviders";
import { toast } from "sonner";
import { AdminSectionTitle } from "@/components/admin/AdminPageTitle";
import { createRandomSecret } from "@/utils/randomId";

export default function SignOnSettings({
  embedded = false,
  hideApi = false,
  hasPassword = true,
  ssoBound = false,
  passkeyCount = 0,
}: {
  embedded?: boolean;
  hideApi?: boolean;
  hasPassword?: boolean;
  ssoBound?: boolean;
  passkeyCount?: number;
}) {
  const { t } = useTranslation();
  const { settings, loading, error } = useSettings();
  const [providerDefs, setProviderDefs] = React.useState<any>({});
  const [providerList, setProviderList] = React.useState<string[]>([]);
  const [currentProvider, setCurrentProvider] = React.useState<string>("");
  const [providerValues, setProviderValues] = React.useState<any>({});
  const [hydrated, setHydrated] = React.useState(false);
  const [providerError, setProviderError] = React.useState("");
  const [keepOneOpen, setKeepOneOpen] = React.useState(false);
  const passwordDisabled = Boolean(settings.disable_password_login);
  const oauthEnabled = Boolean(settings.o_auth_enabled);

  const rejectIfLastSignInMethod = (nextPasswordDisabled: boolean, nextOauthEnabled: boolean) => {
    const remaining = remainingSignInMethods({
      passwordDisabled: nextPasswordDisabled,
      hasPassword,
      oauthEnabled: nextOauthEnabled,
      ssoBound,
      passkeyCount,
    });
    if (remaining === 0) {
      setKeepOneOpen(true);
      throw new Error("last-sign-in-method");
    }
  };


  // 拉取所有 provider 及字段定义
  React.useEffect(() => {
    if (loading) return;
    fetch("/api/admin/settings/oidc")
      .then((res) => res.json())
      .then((data) => {
        if (data.status === "success" && data.data) {
          setProviderDefs(data.data);
          const providers = Object.keys(data.data);
          setProviderList(providers);
          const initialProvider =
            settings.o_auth_provider && providers.includes(settings.o_auth_provider)
              ? settings.o_auth_provider
              : "";
          setCurrentProvider(initialProvider);
          if (!initialProvider) setHydrated(true);
        } else {
          setProviderError(data.message || t("settings.sso.provider_fetch_failed"));
          setHydrated(true);
        }
      })
      .catch(() => {
        setProviderError(t("settings.sso.provider_fetch_failed"));
        setHydrated(true);
      });
  }, [loading, settings.o_auth_provider, t]);

  // 拉取当前 provider 的设置
  React.useEffect(() => {
    if (!currentProvider) return;
    fetch(`/api/admin/settings/oidc?provider=${currentProvider}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.status === "success" && data.data) {
          try {
            setProviderValues(JSON.parse(data.data.addition || "{}"));
          } catch {
            setProviderValues({});
          }
        } else {
          setProviderError(data.message || t("settings.sso.provider_settings_fetch_failed"));
        }
      })
      .catch(() => setProviderError(t("settings.sso.provider_settings_fetch_failed")))
      .finally(() => setHydrated(true));
  }, [currentProvider, t]);

  // 处理保存
  const handleOidcSave = async (values: any) => {
    setProviderError("");
    const body = {
      name: currentProvider,
      addition: JSON.stringify(values),
    };
    try {
      const res = await fetch("/api/admin/settings/oidc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.status !== "success") {
        setProviderError(data.message || t("settings.sso.provider_save_failed"));
      } else {
        setProviderValues(values);
      }
    } catch {
      setProviderError(t("settings.sso.provider_save_failed"));
    }
  };

  // 渲染 provider 的输入项已抽象到 utils/renderProviders.tsx 中

  if (loading) {
    return embedded ? (
      <Stack spacing={1.5} role="status" aria-label={t("common.loading")}>
        <Skeleton height={36} />
        <Skeleton height={36} />
        <Skeleton height={72} />
      </Stack>
    ) : (
      <SettingsPageSkeleton />
    );
  }
  if (error) {
    return <Text color="red">{error}</Text>;
  }
  if (providerError) {
    return <Text color="red">{providerError}</Text>;
  }

  return (
    <>
      {hydrated || embedded ? null : (
        <div data-admin-route-pending="true" hidden />
      )}
      {embedded ? null : (
        <AdminSectionTitle>{t("settings.sign_on.title")}</AdminSectionTitle>
      )}
      <SettingCardSwitch
        title={t("settings.sign_on.disable_password")}
        defaultChecked={settings.disable_password_login}
        onChange={async (checked) => {
          rejectIfLastSignInMethod(checked, oauthEnabled);
          await updateSettingsWithToast({ disable_password_login: checked }, t);
        }}
      />
      <SettingCardLabel>{t("settings.sso.title")}</SettingCardLabel>
      <SettingCardSwitch
        title={t("settings.sso.enable")}
        defaultChecked={settings.o_auth_enabled}
        description={t("settings.sso.enable_description")}
        onChange={async (checked) => {
          rejectIfLastSignInMethod(passwordDisabled, checked);
          await updateSettingsWithToast({ o_auth_enabled: checked }, t);
        }}
      />
      <LastSignInMethodDialog open={keepOneOpen} onClose={() => setKeepOneOpen(false)} />
      <SettingCardSelect
        title={String(t("settings.sso.provider"))}
        description={String(t("settings.sso.provider_description"))}
        options={providerList.map((p) => ({ value: p, label: p }))}
        value={currentProvider}
        OnSave={async (val: string) => {
          if (val === currentProvider) return;
          await updateSettingsWithToast({ o_auth_provider: val }, t);
          setCurrentProvider(val);
        }}
      />
      {renderProviderInputs({
        currentProvider,
        providerDefs,
        providerValues,
        translationPrefix: "settings.sso." + currentProvider,
        title: t("settings.sso.provider_fields"),
        description: t("settings.sso.provider_fields_description"),
        footer: t("settings.sso.callback_url_tips", { url: `${window.location.origin}/api/oauth_callback` }),
        setProviderValues,
        handleSave: handleOidcSave,
        t,
      })}
      {hideApi ? null : (
        <>
          <SettingCardLabel>API</SettingCardLabel>
          <ApiCard />
        </>
      )}
    </>
  );
}

const ApiCard = () => {
  const { settings } = useSettings();
  const { t } = useTranslation();
  const [apiValues, setApiValues] = React.useState<string>(settings?.api_key || "" );

  // 生成32位加密安全随机字符串
  const generateRandomString = () => `lite-${createRandomSecret(32)}`;

  // 处理生成按钮点击
  const handleGenerateApiKey = () => {
    const newApiKey = generateRandomString();
    setApiValues(newApiKey);
  };

  // 初始化API值
  React.useEffect(() => {
    if (settings?.api_key) {
      setApiValues(settings.api_key);
    }
  }, [settings?.api_key]);

  return (
    <SettingCardShortTextInput
        title={t("settings.api.title")}
        description={t("settings.api.description")}
        value={apiValues}
        onChange={(e) => setApiValues(e.target.value)}
        OnSave={async (values) => {
          if (!values) {
            await updateSettingsWithToast({ api_key: "" }, t);
            return;
          }
          if (values.length < 12) {
            toast.error(t("settings.api.key_length_error"));
            return;
          }
          await updateSettingsWithToast({ api_key: values }, t);
        }}
      >
        <div className="flex flex-row gap-2 justify-start items-center">
          <Button variant="soft" color="green" onClick={handleGenerateApiKey}>{t('common.generate')}</Button>
        </div>
      </SettingCardShortTextInput>
  )
}
