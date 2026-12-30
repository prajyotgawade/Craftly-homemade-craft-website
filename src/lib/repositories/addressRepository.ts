import type { Address } from "@/types";
import {
  resolveDefaultAddressPromotion,
  resolveSetDefaultAddress,
  resolveUpdateAddressDefaults,
} from "@/lib/validation";
import { featureFlags } from "@/config/features";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { SupabaseAddressRepository } from "@/lib/supabase/commerceRepositories";

export interface AddressRepository {
  list(userId: string): Promise<Address[]>;
  getById(id: string): Promise<Address | null>;
  create(address: Omit<Address, "id">): Promise<Address>;
  update(id: string, updates: Partial<Address>): Promise<Address>;
  remove(id: string, userId: string): Promise<void>;
  setDefault(id: string, userId: string): Promise<void>;
}

const STORAGE_KEY = "craftly_saved_addresses";

const INITIAL_MOCK_ADDRESSES: Address[] = [];

export class MockAddressRepository implements AddressRepository {
  private getStorage(): Address[] {
    if (typeof window === "undefined") return INITIAL_MOCK_ADDRESSES;

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_MOCK_ADDRESSES));
        return INITIAL_MOCK_ADDRESSES;
      }
      return JSON.parse(raw) as Address[];
    } catch (e) {
      console.error("[MockAddressRepository] Error reading addresses:", e);
      return INITIAL_MOCK_ADDRESSES;
    }
  }

  private setStorage(items: Address[]): void {
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    }
  }

  async list(userId: string): Promise<Address[]> {
    await new Promise((resolve) => setTimeout(resolve, 150));
    const all = this.getStorage();
    return all.filter((a) => a.userId === userId);
  }

  async getById(id: string): Promise<Address | null> {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const all = this.getStorage();
    return all.find((a) => a.id === id) || null;
  }

  async create(addressInput: Omit<Address, "id">): Promise<Address> {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const all = this.getStorage();
    const userAddresses = all.filter((a) => a.userId === addressInput.userId);

    if (userAddresses.length >= featureFlags.maxSavedAddresses) {
      throw new Error(`Maximum limit of ${featureFlags.maxSavedAddresses} saved addresses reached.`);
    }

    const newId = `addr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const shouldBeDefault = addressInput.isDefault || userAddresses.length === 0;

    let updatedList = all;
    if (shouldBeDefault) {
      // Clear previous default for this user
      updatedList = updatedList.map((a) =>
        a.userId === addressInput.userId ? { ...a, isDefault: false } : a
      );
    }

    const created: Address = {
      ...addressInput,
      id: newId,
      isDefault: shouldBeDefault,
    };

    updatedList.push(created);
    this.setStorage(updatedList);
    return created;
  }

  async update(id: string, updates: Partial<Address>): Promise<Address> {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const all = this.getStorage();
    const target = all.find((a) => a.id === id);

    if (!target) {
      throw new Error(`Address with ID ${id} not found.`);
    }

    const otherUsersAddrs = all.filter((a) => a.userId !== target.userId);
    const userAddrs = all.filter((a) => a.userId === target.userId);
    const updatedUserAddrs = resolveUpdateAddressDefaults(userAddrs, id, updates);

    this.setStorage([...otherUsersAddrs, ...updatedUserAddrs]);
    const updatedAddress = updatedUserAddrs.find((a) => a.id === id);
    if (!updatedAddress) {
      throw new Error(`Address with ID ${id} not found after update.`);
    }
    return updatedAddress;
  }

  async remove(id: string, userId: string): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const all = this.getStorage();
    const userAddrs = all.filter((a) => a.userId === userId);
    const otherUsersAddrs = all.filter((a) => a.userId !== userId);

    const promotedUserAddrs = resolveDefaultAddressPromotion(userAddrs, id);
    this.setStorage([...otherUsersAddrs, ...promotedUserAddrs]);
  }

  async setDefault(id: string, userId: string): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 150));
    const all = this.getStorage();
    const otherUsersAddrs = all.filter((a) => a.userId !== userId);
    const userAddrs = all.filter((a) => a.userId === userId);

    const updatedUserAddrs = resolveSetDefaultAddress(userAddrs, id);
    this.setStorage([...otherUsersAddrs, ...updatedUserAddrs]);
  }
}

export const addressRepository: AddressRepository = isSupabaseMode()
  ? new SupabaseAddressRepository()
  : new MockAddressRepository();

