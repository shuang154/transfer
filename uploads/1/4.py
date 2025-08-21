import os
import sys
import json
from openai import OpenAI
# 通 过 环 境 变 量 获 取  API Key， 如 果 没 有 则 使 用 硬 编 码 （ 请 替 换 为 你 自 己 的  Key）
API_KEY = os.getenv("DEEPSEEK_API_KEY") or "sk-13637d6179c2455fabdea31cdfcafb89"
# 初 始 化 客 户 端
client = OpenAI(
    api_key=API_KEY,
    base_url="https://api.deepseek.com"
)
# 选 择 模 型
print("请 选 择 模 型 ： ")
print("1. deepseek-chat (V3-0324)")
print("2. deepseek-reasoner (R1-0528)")
model_choice = input("输 入  1 或  2: ").strip()
if model_choice == "1":
    model_name = "deepseek-chat"
    is_reasoner_model = False
elif model_choice == "2":
    model_name = "deepseek-reasoner"
    is_reasoner_model = True
else:
    print("无 效 输 入 ， 默 认 使 用  deepseek-chat")
    model_name = "deepseek-chat"
    is_reasoner_model = False
# 存 储 聊 天 历 史
messages = [
    {"role": "system", "content": "你 是 一 个 乐 于 助 人 的 助 手 。 "}
]
print(f"\n✅  使 用 模 型 : {model_name}")
print("输 入  'exit' 或  'quit' 退 出 \n")
while True:
    user_input = input("你 : ")
    if user_input.strip().lower() in ["exit", "quit"]:
        print("👋 再 见 ！ ")
        break
    # 将 用 户 输 入 添 加 到 聊 天 历 史
    messages.append({"role": "user", "content": user_input})
    # 调 用  API， 将  stream 参 数 设 置 为  True
    stream = client.chat.completions.create(
        model=model_name,
        messages=messages,
        stream=True
    )
    full_reply_content = ""
    full_reasoning_content = ""
    # 标 记 ， 用 于 确 保 思 考 过 程 只 显 示 一 次
    reasoning_printed = False
    # 打 印 助 手 回 复 的 前 缀
    print("\nDeepSeek: ", end="", flush=True)
    # 迭 代 流 式 输 出
    for chunk in stream:
        delta = chunk.choices[0].delta
        # 尝 试 从 不 同 的 字 段 中 获 取 内 容
        content = getattr(delta, "content", None)
        reasoning_content = getattr(delta, "reasoning_content", None)
        # 优 先 处 理 并 打 印 思 考 过 程
        if is_reasoner_model and reasoning_content:
            if not reasoning_printed:
                print("\n🤔 思 考 过 程 ： \n", end="", flush=True)
                reasoning_printed = True
            print(reasoning_content, end="", flush=True)
        # 然 后 处 理 并 累 加 最 终 答 案
        elif content is not None:
            # 如 果 思 考 过 程 已 经 打 印 ， 那 么 在 最 终 答 案 之 前 添 加 一 个 空 行
            if is_reasoner_model and reasoning_printed and full_reply_content == "":
                print("\n")
            print(content, end="", flush=True)
            full_reply_content += content
    # 打 印 换 行 符 以 分 隔 下 一 个 输 入
    print("\n")
    # 将 完 整 的 回 复 添 加 到 聊 天 历 史
    messages.append({"role": "assistant", "content": full_reply_content})