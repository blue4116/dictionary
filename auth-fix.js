/* ことば辞典 ログイン修正パッチ
 * 既存アカウント・パスワード・辞典データは変更/削除しません。
 * index.html の script.js 読み込み直後にこのファイルを読み込んでください。
 */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const message = $("authMessage");
  const submit = $("authSubmit");

  function showMessage(text, isError = true) {
    if (!message) return;
    message.textContent = text;
    message.style.color = isError ? "var(--danger)" : "var(--success)";
  }

  function translateAuthError(error) {
    const msg = String(error?.message || error || "");
    const code = String(error?.code || "");

    if (/invalid login credentials/i.test(msg)) {
      return "メールアドレスまたはパスワードが正しくありません。入力内容をご確認ください。";
    }
    if (/email not confirmed/i.test(msg)) {
      return "メールアドレスの確認が完了していません。確認メールをご確認ください。";
    }
    if (/too many requests|rate limit/i.test(msg)) {
      return "試行回数が多くなっています。少し時間をおいてから再度お試しください。";
    }
    if (/fetch|network|failed to fetch/i.test(msg)) {
      return "通信に失敗しました。ネット接続を確認し、ページを再読み込みしてください。";
    }
    if (/invalid api key|apikey/i.test(msg) || code === "PGRST301") {
      return "認証設定を読み込めません。config.js の Supabase URL と Publishable key を確認してください。";
    }
    return `ログインに失敗しました：${msg || "原因を特定できませんでした。"}`;
  }

  async function boot() {
    try {
      if (!window.supabase?.createClient) {
        throw new Error("Supabaseのライブラリを読み込めません。");
      }
      if (typeof SUPABASE_URL === "undefined" || typeof SUPABASE_PUBLISHABLE_KEY === "undefined") {
        throw new Error("Supabaseの設定値が見つかりません。config.jsを確認してください。");
      }

      const client = window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        }
      );

      let displayedUserId = null;
      async function displayUser(user) {
        if (!user || displayedUserId === user.id) return;
        displayedUserId = user.id;

        // 元のアプリが提供する画面・データ読み込み処理をそのまま利用
        if (typeof window.startApp === "function") {
          await window.startApp(user);
        } else {
          $("accountEmail").textContent = user.email || "ログイン中";
          $("authScreen").classList.add("hidden");
          $("appScreen").classList.remove("hidden");
        }
      }

      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      if (data.session?.user) await displayUser(data.session.user);

      client.auth.onAuthStateChange((event, session) => {
        if (session?.user) {
          // Authコールバック内で別のSupabase処理を待たない
          Promise.resolve().then(() => displayUser(session.user)).catch((e) => {
            console.error("ログイン後の画面表示エラー", e);
            showMessage("ログインできましたが、辞典データの読み込みに失敗しました。ページを再読み込みしてください。");
          });
        } else if (event === "SIGNED_OUT") {
          displayedUserId = null;
          if (typeof window.showAuth === "function") window.showAuth();
          else {
            $("authScreen").classList.remove("hidden");
            $("appScreen").classList.add("hidden");
          }
        }
      });

      // 既存のsubmit処理より先に受け取り、重複実行を防ぐ
      $("authForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();

        const email = $("authEmail").value.trim();
        const password = $("authPassword").value;
        if (!email || !password) {
          showMessage("メールアドレスとパスワードを入力してください。");
          return;
        }

        submit.disabled = true;
        showMessage("認証しています…", false);

        try {
          const mode = $("signupTab").classList.contains("active") ? "signup" : "login";

          if (mode === "login") {
            const result = await client.auth.signInWithPassword({ email, password });
            if (result.error) throw result.error;
            if (result.data.session?.user) {
              await displayUser(result.data.session.user);
              showMessage("ログインしました。", false);
            }
          } else {
            const result = await client.auth.signUp({ email, password });
            if (result.error) throw result.error;
            if (result.data.session?.user) {
              await displayUser(result.data.session.user);
              showMessage("アカウントを作成しました。", false);
            } else {
              showMessage("登録を受け付けました。確認メールが届いた場合は、メール内のリンクを開いてからログインしてください。", false);
            }
          }
        } catch (e) {
          console.error("認証エラー", e);
          showMessage(translateAuthError(e));
        } finally {
          submit.disabled = false;
        }
      }, true);

      // 認証初期化に成功したことを画面で確認できるようにする
      if (!data.session) showMessage("メールアドレスとパスワードを入力してログインしてください。", false);
    } catch (e) {
      console.error("ログイン修正パッチの初期化エラー", e);
      showMessage(`${translateAuthError(e)}（ブラウザの再読み込みもお試しください）`);
      if (submit) submit.disabled = false;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
