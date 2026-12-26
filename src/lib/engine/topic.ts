import { AsyncLocalStorage } from "node:async_hooks";

/** 답글로 이어 가는 주제: 쪽지 하나를 처리하는 동안 '어느 주제의 답인지' 기억해 둔다 (say가 읽는다) */
const als = new AsyncLocalStorage<number | null>();
export const inTopic = <T>(topic: number | null, fn: () => Promise<T>): Promise<T> => als.run(topic, fn);
export const currentTopic = () => als.getStore() ?? null;
